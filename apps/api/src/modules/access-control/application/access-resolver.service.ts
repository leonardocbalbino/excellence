import { Injectable } from '@nestjs/common';
import { isPermission, type Permission, PERMISSION_KEYS, type RoleScope } from '@excellence/shared';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { type DataScope, mergeScopes, toRoleScope } from '../domain/data-scope';

/** Acesso efetivo de um usuário: permissões (cada uma com seu escopo) e estado de MFA. */
export interface UserAccess {
  userId: string;
  companyId: string;
  isActive: boolean;
  mfaEnabled: boolean;
  /** Algum perfil do usuário exige MFA. */
  mfaRequired: boolean;
  /** Senha temporária ainda não trocada. */
  passwordChangeRequired: boolean;
  permissions: ReadonlyMap<Permission, DataScope>;
}

/**
 * Calcula o acesso do usuário a partir dos perfis gravados. O escopo de uma permissão é a
 * união dos escopos dos perfis que a concedem: um escopo não "vaza" para permissões que
 * vêm de outro perfil.
 */
@Injectable()
export class AccessResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolve(userId: string, companyId: string): Promise<UserAccess | null> {
    // Roda antes de existir contexto de requisição: filtra a empresa explicitamente.
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        companyId: true,
        isActive: true,
        mfaEnabled: true,
        mustChangePassword: true,
        isSuperAdmin: true,
        // Escopo own_unit: o posto do cadastro de funcionário (porteiro).
        employee: { select: { unitId: true } },
        // Quem mora (síndico, morador): condomínio e unidade do cadastro de morador (ADR 0031).
        resident: { select: { unitId: true, residenceId: true, isActive: true } },
        userRoles: {
          select: {
            role: {
              select: {
                requiresMfa: true,
                permissions: { select: { permissionKey: true } },
                scopes: { select: { type: true, unitId: true, departmentId: true } },
              },
            },
          },
        },
      },
    });
    if (!user) return null;
    // Em outra empresa, só o super admin da plataforma (ADR 0030), com o catálogo todo.
    const visiting = user.companyId !== companyId;
    if (visiting && !user.isSuperAdmin) return null;

    const scopesByPermission = new Map<Permission, RoleScope[]>();
    // TODO(mfa): MFA desligado temporariamente até validar com o cliente (ver AuthService.login).
    const mfaRequired = false;
    for (const { role } of user.userRoles) {
      // mfaRequired ||= role.requiresMfa;
      const scopes = role.scopes.map(toRoleScope);
      for (const { permissionKey } of role.permissions) {
        if (!isPermission(permissionKey)) continue;
        scopesByPermission.set(permissionKey, [
          ...(scopesByPermission.get(permissionKey) ?? []),
          ...scopes,
        ]);
      }
    }

    const permissions = new Map<Permission, DataScope>();
    // Perfis e cadastro de funcionário são da empresa do cadastro: fora dela não valem.
    if (!visiting) {
      const resident = user.resident?.isActive ? user.resident : null;
      const ownUnitId = user.employee?.unitId ?? resident?.unitId ?? null;
      const ownResidence = resident?.residenceId
        ? { id: resident.residenceId, unitId: resident.unitId }
        : null;
      for (const [permission, scopes] of scopesByPermission)
        permissions.set(permission, mergeScopes(scopes, ownUnitId, ownResidence));
    }
    // Super admin (desenvolvedor): todo o catálogo, com escopo de empresa.
    if (user.isSuperAdmin) {
      const companyWide = mergeScopes([{ type: 'company' }]);
      for (const permission of PERMISSION_KEYS) permissions.set(permission, companyWide);
    }

    return {
      userId,
      companyId,
      isActive: user.isActive,
      mfaEnabled: user.mfaEnabled,
      mfaRequired,
      passwordChangeRequired: user.mustChangePassword,
      permissions,
    };
  }
}
