import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type Resident,
  type residentInputSchema,
  type ResidentKind,
  residenceLabel,
} from '@excellence/shared';
import type { z } from 'zod';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { AuditService, toAuditJson } from '../../audit/application/audit.service';
import { invalidReference } from '../../organization/application/catalog-rules';
import { fromCalendarDate, toCalendarDate } from '../../workforce/domain/calendar';
import { newDeviceCode } from '../domain/device-code';
import { GateChanges } from './gate-changes';
import { GateFeaturesService } from './gate-features.service';
import { assertUnitInScope, gateScope, personWhere, residenceFilter } from './gate-scope';

type ResidentInput = z.output<typeof residentInputSchema>;

function select() {
  return {
    id: true,
    name: true,
    kind: true,
    document: true,
    phone: true,
    email: true,
    birthDate: true,
    notes: true,
    isActive: true,
    createdAt: true,
    unit: { select: { id: true, name: true } },
    residence: { select: { id: true, block: true, number: true } },
    faceHash: true,
    faceUpdatedAt: true,
    user: {
      select: {
        id: true,
        email: true,
        isActive: true,
        userRoles: { select: { role: { select: { name: true } } } },
      },
    },
    // Link do cadastro facial ainda válido (para mostrar "link enviado").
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
  kind: ResidentKind;
  document: string | null;
  phone: string | null;
  email: string | null;
  birthDate: Date | null;
  notes: string | null;
  isActive: boolean;
  createdAt: Date;
  unit: { id: string; name: string };
  residence: { id: string; block: string | null; number: string } | null;
  faceHash: string | null;
  faceUpdatedAt: Date | null;
  user: {
    id: string;
    email: string;
    isActive: boolean;
    userRoles: { role: { name: string } }[];
  } | null;
  enrollmentLinks: { id: string }[];
}

function toResident(row: Row): Resident {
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
    birthDate: fromCalendarDate(row.birthDate),
    notes: row.notes,
    isActive: row.isActive,
    faceStatus: row.faceHash ? 'active' : row.enrollmentLinks.length > 0 ? 'link_sent' : 'none',
    faceUpdatedAt: row.faceUpdatedAt?.toISOString() ?? null,
    account: row.user
      ? {
          userId: row.user.id,
          email: row.user.email,
          isActive: row.user.isActive,
          roles: row.user.userRoles.map((r) => r.role.name),
        }
      : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** Pessoas do condomínio: moradores, dependentes, prestadores e funcionários do condomínio. */
@Injectable()
export class ResidentsService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly features: GateFeaturesService,
    private readonly changes: GateChanges,
  ) {}

  async list(
    query: { unitId: string; residenceId?: string | undefined; includeInactive: boolean },
    grant: AccessGrant,
  ): Promise<Resident[]> {
    await this.features.assertPeopleAccess(query.unitId, grant);
    const rows = await this.db.client.resident.findMany({
      where: {
        unitId: query.unitId,
        // Quem mora só vê as pessoas da própria unidade (ADR 0031).
        ...residenceFilter(gateScope(grant), query.unitId),
        ...(query.residenceId ? { residenceId: query.residenceId } : {}),
        ...(query.includeInactive ? {} : { isActive: true }),
      },
      select: select(),
      orderBy: { name: 'asc' },
    });
    return rows.map(toResident);
  }

  async get(id: string, grant: AccessGrant): Promise<Resident> {
    const row = await this.db.client.resident.findFirst({
      where: { id, ...personWhere(gateScope(grant)) },
      select: select(),
    });
    if (!row) throw new NotFoundException('Pessoa não encontrada.');
    return toResident(row);
  }

  async save(id: string | null, input: ResidentInput, grant: AccessGrant): Promise<Resident> {
    const before = id ? await this.get(id, grant) : null;
    // Trocar de condomínio também exige o novo dentro do escopo.
    await this.features.assertGateUnit(input.unitId, grant);
    if (before && before.unit.id !== input.unitId) assertUnitInScope(grant, before.unit.id);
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
      unitId: input.unitId,
      residenceId: input.residenceId ?? null,
      name: input.name,
      kind: input.kind,
      document: input.document,
      phone: input.phone,
      email: input.email,
      birthDate: input.birthDate ? toCalendarDate(input.birthDate) : null,
      notes: input.notes,
      isActive: input.isActive,
    };
    const deviceCode = id ? '' : await this.freeDeviceCode(input.unitId);
    const saved = await this.db.client.$transaction(async (tx) => {
      const row = id
        ? await tx.resident.update({ where: { id }, data, select: select() })
        : await tx.resident.create({
            data: { ...data, companyId: grant.companyId, deviceCode },
            select: select(),
          });
      const after = toResident(row);
      await this.audit.record(
        {
          action: id ? 'resident.updated' : 'resident.created',
          resourceType: 'resident',
          resourceId: after.id,
          metadata: toAuditJson({ before, after }),
        },
        tx,
      );
      return after;
    });
    // Nome, situação ou condomínio mudaram: os leitores recebem o estado novo.
    this.changes.unitChanged(saved.unit.id);
    if (before && before.unit.id !== saved.unit.id) this.changes.unitChanged(before.unit.id);
    return saved;
  }

  /** Código dos leitores ainda livre no condomínio. */
  private async freeDeviceCode(unitId: string): Promise<string> {
    for (;;) {
      const code = newDeviceCode('resident');
      const taken = await this.db.client.resident.findFirst({
        where: { unitId, deviceCode: code },
        select: { id: true },
      });
      if (!taken) return code;
    }
  }
}
