import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type PlatformCompany,
  type PlatformCompanyCreated,
  type platformCompanyInputSchema,
  ProblemType,
} from '@excellence/shared';
import type { z } from 'zod';
import { ProblemException } from '../../../common/errors/problem.exception';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { fromRoleScope } from '../../access-control/domain/data-scope';
import { DEFAULT_ROLE_TEMPLATES } from '../../access-control/domain/default-roles';
import { AuditService } from '../../audit/application/audit.service';
import { generateTemporaryPassword } from '../../auth/application/password.service';
import { PasswordHasher } from '../../auth/infrastructure/password-hasher';
import { invalidReference } from '../../organization/application/catalog-rules';

type CompanyInput = z.output<typeof platformCompanyInputSchema>;

function forbidden(): ProblemException {
  return new ProblemException({
    type: ProblemType.Forbidden,
    title: 'Forbidden',
    status: HttpStatus.FORBIDDEN,
    detail: 'Área do super admin da plataforma.',
  });
}

/**
 * Administração da plataforma (ADR 0030): fora do isolamento por empresa. Só o super admin
 * (marcado direto no banco) usa; cada chamada confere a marca no cadastro.
 */
@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly audit: AuditService,
  ) {}

  async assertPlatformAdmin(userId: string): Promise<{ companyId: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isSuperAdmin: true, isActive: true, companyId: true },
    });
    if (!user?.isActive || !user.isSuperAdmin) throw forbidden();
    return { companyId: user.companyId };
  }

  async companies(userId: string): Promise<PlatformCompany[]> {
    await this.assertPlatformAdmin(userId);
    const rows = await this.prisma.company.findMany({
      select: {
        id: true,
        name: true,
        legalName: true,
        cnpj: true,
        createdAt: true,
        _count: { select: { users: true, employees: true, units: true } },
      },
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      legalName: row.legalName,
      cnpj: row.cnpj,
      users: row._count.users,
      employees: row._count.employees,
      units: row._count.units,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  /** Empresa nova com os perfis padrão e o primeiro administrador (senha temporária). */
  async createCompany(userId: string, input: CompanyInput): Promise<PlatformCompanyCreated> {
    const admin = await this.assertPlatformAdmin(userId);
    if (input.cnpj) {
      const taken = await this.prisma.company.findUnique({
        where: { cnpj: input.cnpj },
        select: { id: true },
      });
      if (taken) throw invalidReference('cnpj', 'Já existe uma empresa com este CNPJ.');
    }
    const emailTaken = await this.prisma.user.findUnique({
      where: { email: input.adminEmail },
      select: { id: true },
    });
    if (emailTaken) {
      throw invalidReference('adminEmail', 'Este e-mail já é login de outra conta.');
    }
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await this.hasher.hash(temporaryPassword);

    const company = await this.prisma.$transaction(async (tx) => {
      const created = await tx.company.create({
        data: { name: input.name, legalName: input.legalName, cnpj: input.cnpj ?? null },
        select: { id: true },
      });
      const roleIds: Partial<Record<string, string>> = {};
      for (const template of DEFAULT_ROLE_TEMPLATES) {
        const role = await tx.role.create({
          data: {
            companyId: created.id,
            name: template.name,
            description: template.description,
            requiresMfa: template.requiresMfa,
            isSystem: true,
            templateKey: template.key,
          },
          select: { id: true },
        });
        roleIds[template.key] = role.id;
        await tx.rolePermission.createMany({
          data: template.permissions.map((permissionKey) => ({
            companyId: created.id,
            roleId: role.id,
            permissionKey,
          })),
        });
        await tx.roleScope.createMany({
          data: template.scopes.map((scope) => ({
            companyId: created.id,
            roleId: role.id,
            ...fromRoleScope(scope),
          })),
        });
      }
      if (roleIds.employee) {
        await tx.company.update({
          where: { id: created.id },
          data: { defaultEmployeeRoleId: roleIds.employee },
        });
      }
      const user = await tx.user.create({
        data: {
          companyId: created.id,
          email: input.adminEmail,
          name: input.adminName,
          passwordHash,
          mustChangePassword: true,
        },
        select: { id: true },
      });
      if (roleIds.admin) {
        await tx.userRole.create({
          data: { companyId: created.id, userId: user.id, roleId: roleIds.admin },
        });
      }
      const event = {
        action: 'platform.company_created',
        resourceType: 'company',
        resourceId: created.id,
        actorUserId: userId,
        metadata: { name: input.name, adminEmail: input.adminEmail },
      };
      await this.audit.record({ ...event, companyId: created.id }, tx);
      await this.audit.record({ ...event, companyId: admin.companyId }, tx);
      return created;
    });

    const [listed] = (await this.companies(userId)).filter((c) => c.id === company.id);
    if (!listed) throw new Error('Empresa criada não encontrada');
    return { company: listed, admin: { email: input.adminEmail, temporaryPassword } };
  }
}
