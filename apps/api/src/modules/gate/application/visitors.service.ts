import { Injectable, NotFoundException } from '@nestjs/common';
import {
  residenceLabel,
  type Visitor,
  type visitorInputSchema,
  type VisitorKind,
  type visitorListQuerySchema,
  type VisitorStatus,
} from '@excellence/shared';
import type { z } from 'zod';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { AuditService, toAuditJson } from '../../audit/application/audit.service';
import { FilesService } from '../../files/application/files.service';
import { invalidReference } from '../../organization/application/catalog-rules';
import { newDeviceCode } from '../domain/device-code';
import { GateChanges } from './gate-changes';
import { GateFeaturesService } from './gate-features.service';
import { gateScope, personWhere, residenceFilter, residenceOnly } from './gate-scope';

type VisitorInput = z.output<typeof visitorInputSchema>;
type ListQuery = z.output<typeof visitorListQuerySchema>;

function select() {
  return {
    id: true,
    name: true,
    kind: true,
    document: true,
    phone: true,
    email: true,
    notes: true,
    validFrom: true,
    validUntil: true,
    cancelledAt: true,
    createdAt: true,
    faceHash: true,
    faceUpdatedAt: true,
    unit: { select: { id: true, name: true } },
    residence: { select: { id: true, block: true, number: true } },
    invitedBy: { select: { id: true, name: true } },
    enrollmentLinks: {
      where: { usedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
      take: 1,
    },
  } as const;
}

interface Row {
  id: string;
  name: string;
  kind: VisitorKind;
  document: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  validFrom: Date;
  validUntil: Date;
  cancelledAt: Date | null;
  createdAt: Date;
  faceHash: string | null;
  faceUpdatedAt: Date | null;
  unit: { id: string; name: string };
  residence: { id: string; block: string | null; number: string } | null;
  invitedBy: { id: string; name: string };
  enrollmentLinks: { id: string }[];
}

export function visitorStatus(
  visitor: { validFrom: Date; validUntil: Date; cancelledAt: Date | null },
  now = new Date(),
): VisitorStatus {
  if (visitor.cancelledAt) return 'cancelled';
  if (visitor.validUntil.getTime() <= now.getTime()) return 'ended';
  if (visitor.validFrom.getTime() > now.getTime()) return 'scheduled';
  return 'active';
}

function toVisitor(row: Row): Visitor {
  return {
    id: row.id,
    unit: row.unit,
    residence: row.residence
      ? { id: row.residence.id, label: residenceLabel(row.residence.block, row.residence.number) }
      : null,
    name: row.name,
    kind: row.kind,
    document: row.document,
    phone: row.phone,
    email: row.email,
    notes: row.notes,
    validFrom: row.validFrom.toISOString(),
    validUntil: row.validUntil.toISOString(),
    status: visitorStatus(row),
    faceStatus: row.faceHash ? 'active' : row.enrollmentLinks.length > 0 ? 'link_sent' : 'none',
    faceUpdatedAt: row.faceUpdatedAt?.toISOString() ?? null,
    invitedBy: row.invitedBy,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Visitantes (ADR 0028): convite com período de validade. Com rosto e dentro do período, o
 * visitante vai para os leitores com a mesma validade; depois o rosto é apagado.
 */
@Injectable()
export class VisitorsService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly features: GateFeaturesService,
    private readonly files: FilesService,
    private readonly changes: GateChanges,
  ) {}

  async list(query: ListQuery, grant: AccessGrant): Promise<Visitor[]> {
    await this.features.assertPeopleAccess(query.unitId, grant);
    const own = residenceFilter(gateScope(grant), query.unitId);
    const now = new Date();
    const rows =
      query.period === 'current'
        ? await this.db.client.visitor.findMany({
            where: { unitId: query.unitId, ...own, cancelledAt: null, validUntil: { gt: now } },
            select: select(),
            orderBy: [{ validFrom: 'asc' }, { name: 'asc' }],
            take: 500,
          })
        : await this.db.client.visitor.findMany({
            where: {
              unitId: query.unitId,
              ...own,
              OR: [{ cancelledAt: { not: null } }, { validUntil: { lte: now } }],
            },
            select: select(),
            orderBy: [{ validUntil: 'desc' }, { id: 'desc' }],
            take: 200,
          });
    return rows.map(toVisitor);
  }

  async get(id: string, grant: AccessGrant): Promise<Visitor> {
    const row = await this.db.client.visitor.findFirst({
      where: { id, ...personWhere(gateScope(grant)) },
      select: select(),
    });
    if (!row) throw new NotFoundException('Visitante não encontrado.');
    return toVisitor(row);
  }

  async save(id: string | null, input: VisitorInput, grant: AccessGrant): Promise<Visitor> {
    const before = id ? await this.get(id, grant) : null;
    if (before && before.unit.id !== input.unitId) {
      throw invalidReference('unitId', 'A visita não pode mudar de condomínio. Cadastre outra.');
    }
    if (before && (before.status === 'cancelled' || before.status === 'ended')) {
      throw invalidReference('validUntil', 'Esta visita já terminou. Cadastre outra.');
    }
    const scope = gateScope(grant);
    if (residenceOnly(scope, input.unitId)) {
      // Morador convida só para a própria unidade (ADR 0031).
      await this.features.assertPeopleAccess(input.unitId, grant);
      if (!input.residenceId || !scope.residenceIds.includes(input.residenceId)) {
        throw invalidReference('residenceId', 'Escolha a sua unidade.');
      }
    } else {
      await this.features.assertGateUnit(input.unitId, grant);
    }
    await this.features.assertFeature(input.unitId, 'visitors');
    if (!before && Date.parse(input.validUntil) <= Date.now()) {
      throw invalidReference('validUntil', 'O fim da visita já passou.');
    }
    if (input.residenceId) {
      const residence = await this.db.client.residence.findFirst({
        where: { id: input.residenceId, unitId: input.unitId },
        select: { id: true },
      });
      if (!residence) {
        throw invalidReference('residenceId', 'Unidade não encontrada neste condomínio.');
      }
    }
    const data = {
      residenceId: input.residenceId ?? null,
      name: input.name,
      kind: input.kind,
      document: input.document,
      phone: input.phone,
      email: input.email,
      notes: input.notes,
      validFrom: new Date(input.validFrom),
      validUntil: new Date(input.validUntil),
    };
    const deviceCode = id ? '' : await this.freeDeviceCode(input.unitId);
    const saved = await this.db.client.$transaction(async (tx) => {
      const row = id
        ? await tx.visitor.update({ where: { id }, data, select: select() })
        : await tx.visitor.create({
            data: {
              ...data,
              unitId: input.unitId,
              companyId: grant.companyId,
              deviceCode,
              createdBy: grant.userId,
            },
            select: select(),
          });
      const after = toVisitor(row);
      await this.audit.record(
        {
          action: id ? 'visitor.updated' : 'visitor.created',
          resourceType: 'visitor',
          resourceId: after.id,
          metadata: toAuditJson({ before, after }),
        },
        tx,
      );
      return after;
    });
    this.changes.unitChanged(saved.unit.id);
    return saved;
  }

  /** Cancela a visita: sai dos leitores, o link deixa de valer e o rosto é apagado. */
  async cancel(id: string, grant: AccessGrant): Promise<Visitor> {
    const before = await this.get(id, grant);
    if (before.status === 'cancelled') return before;
    const { faceFileId } = await this.db.client.visitor.findUniqueOrThrow({
      where: { id },
      select: { faceFileId: true },
    });
    const now = new Date();
    const saved = await this.db.client.$transaction(async (tx) => {
      await tx.gateEnrollmentLink.updateMany({
        where: { visitorId: id, usedAt: null, revokedAt: null },
        data: { revokedAt: now },
      });
      const row = await tx.visitor.update({
        where: { id },
        data: { cancelledAt: now, faceFileId: null, faceHash: null, faceUpdatedAt: null },
        select: select(),
      });
      await this.audit.record(
        { action: 'visitor.cancelled', resourceType: 'visitor', resourceId: id },
        tx,
      );
      return toVisitor(row);
    });
    if (faceFileId) await this.files.destroy(faceFileId).catch(() => undefined);
    this.changes.unitChanged(saved.unit.id);
    return saved;
  }

  private async freeDeviceCode(unitId: string): Promise<string> {
    for (;;) {
      const code = newDeviceCode('visitor');
      const taken = await this.db.client.visitor.findFirst({
        where: { unitId, deviceCode: code },
        select: { id: true },
      });
      if (!taken) return code;
    }
  }
}
