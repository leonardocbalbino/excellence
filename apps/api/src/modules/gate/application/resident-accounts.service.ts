import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import {
  ProblemType,
  type ResidentAccountCreated,
  type ResidentAccountRole,
} from '@excellence/shared';
import { ProblemException } from '../../../common/errors/problem.exception';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { AuditService } from '../../audit/application/audit.service';
import { generateTemporaryPassword } from '../../auth/application/password.service';
import { PasswordHasher } from '../../auth/infrastructure/password-hasher';
import { invalidReference } from '../../organization/application/catalog-rules';
import { GateFeaturesService } from './gate-features.service';
import { assertUnitInScope, gateScope, unitWhere } from './gate-scope';

function alreadyExists(detail: string): ProblemException {
  return new ProblemException({
    type: ProblemType.AccountAlreadyExists,
    title: 'Conflict',
    status: HttpStatus.CONFLICT,
    detail,
  });
}

/**
 * Login de quem mora (ADR 0031): o condomínio dá acesso ao morador (a própria unidade) ou ao
 * síndico (o condomínio). A conta nasce com senha temporária, trocada no primeiro acesso, e o
 * perfil padrão correspondente.
 */
@Injectable()
export class ResidentAccountsService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly audit: AuditService,
    private readonly features: GateFeaturesService,
  ) {}

  async create(
    residentId: string,
    role: ResidentAccountRole,
    grant: AccessGrant,
  ): Promise<ResidentAccountCreated> {
    const resident = await this.find(residentId, grant);
    assertUnitInScope(grant, resident.unitId);
    await this.features.assertFeature(resident.unitId, 'resident_app');
    if (!resident.isActive) throw invalidReference('residentId', 'Esta pessoa está inativa.');
    if (!resident.email) {
      throw invalidReference('email', 'Cadastre o e-mail da pessoa: ele será o login.');
    }
    if (role === 'resident' && !resident.residenceId) {
      throw invalidReference('residenceId', 'Morador precisa estar ligado a uma unidade.');
    }
    if (resident.user?.isActive) throw alreadyExists('Esta pessoa já tem acesso ao sistema.');
    const template = await this.db.client.role.findFirst({
      where: { templateKey: role },
      select: { id: true },
    });
    if (!template) {
      throw invalidReference('role', 'O perfil padrão ainda não existe nesta empresa.');
    }
    if (!resident.user) {
      // O login é único no sistema inteiro (ADR 0006), por isso a consulta sem empresa.
      const taken = await this.prisma.user.findUnique({
        where: { email: resident.email },
        select: { id: true },
      });
      if (taken) throw invalidReference('email', 'Este e-mail já é login de outra conta.');
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await this.hasher.hash(temporaryPassword);
    const email = resident.email;
    await this.db.client.$transaction(async (tx) => {
      const userId = resident.user
        ? (
            await tx.user.update({
              where: { id: resident.user.id },
              data: { isActive: true, passwordHash, mustChangePassword: true },
              select: { id: true },
            })
          ).id
        : (
            await tx.user.create({
              data: {
                companyId: grant.companyId,
                email,
                name: resident.name,
                passwordHash,
                mustChangePassword: true,
              },
              select: { id: true },
            })
          ).id;
      await tx.userRole.deleteMany({ where: { userId } });
      await tx.userRole.create({
        data: { companyId: grant.companyId, userId, roleId: template.id, grantedBy: grant.userId },
      });
      await tx.resident.update({ where: { id: residentId }, data: { userId } });
      await this.audit.record(
        {
          action: 'resident.account_created',
          resourceType: 'resident',
          resourceId: residentId,
          metadata: { userId, role },
        },
        tx,
      );
    });
    return { email, temporaryPassword };
  }

  /** Desativa o login: as sessões abertas caem e a pessoa não entra mais. */
  async disable(residentId: string, grant: AccessGrant): Promise<void> {
    const resident = await this.find(residentId, grant);
    assertUnitInScope(grant, resident.unitId);
    if (!resident.user?.isActive) return;
    const userId = resident.user.id;
    await this.db.client.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { isActive: false } });
      await this.audit.record(
        {
          action: 'resident.account_disabled',
          resourceType: 'resident',
          resourceId: residentId,
          metadata: { userId },
        },
        tx,
      );
    });
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'user_inactive' },
    });
  }

  private async find(id: string, grant: AccessGrant) {
    const resident = await this.db.client.resident.findFirst({
      where: { id, ...unitWhere(gateScope(grant)) },
      select: {
        id: true,
        unitId: true,
        residenceId: true,
        name: true,
        email: true,
        isActive: true,
        user: { select: { id: true, isActive: true } },
      },
    });
    if (!resident) throw new NotFoundException('Pessoa não encontrada.');
    return resident;
  }
}
