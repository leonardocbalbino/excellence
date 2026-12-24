import { Injectable, NotFoundException } from '@nestjs/common';
import { type Residence, type residenceInputSchema, residenceLabel } from '@excellence/shared';
import type { z } from 'zod';
import { Prisma } from '../../../generated/prisma/client';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { AuditService, toAuditJson } from '../../audit/application/audit.service';
import { duplicated, inUse } from '../../organization/application/catalog-rules';
import { GateFeaturesService } from './gate-features.service';
import { canSeeUnit, gateScope } from './gate-scope';

type ResidenceInput = z.output<typeof residenceInputSchema>;

const SELECT = {
  id: true,
  unitId: true,
  block: true,
  number: true,
  _count: { select: { residents: { where: { isActive: true } } } },
} as const;

interface Row {
  id: string;
  unitId: string;
  block: string | null;
  number: string;
  _count: { residents: number };
}

function toResidence(row: Row): Residence {
  return {
    id: row.id,
    unitId: row.unitId,
    block: row.block,
    number: row.number,
    label: residenceLabel(row.block, row.number),
    residents: row._count.residents,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

/** Ordem natural: "Bloco A · 2" antes de "Bloco A · 10". */
const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

/** Unidades residenciais (bloco + número) de um condomínio (ADR 0025). */
@Injectable()
export class ResidencesService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly features: GateFeaturesService,
  ) {}

  async list(unitId: string, grant: AccessGrant): Promise<Residence[]> {
    await this.features.assertPeopleAccess(unitId, grant);
    const scope = gateScope(grant);
    const rows = await this.db.client.residence.findMany({
      // Quem mora só vê a própria unidade (ADR 0031).
      where: {
        unitId,
        ...(canSeeUnit(scope, unitId) ? {} : { id: { in: [...scope.residenceIds] } }),
      },
      select: SELECT,
    });
    return rows
      .map(toResidence)
      .sort(
        (a, b) =>
          collator.compare(a.block ?? '', b.block ?? '') || collator.compare(a.number, b.number),
      );
  }

  private async find(unitId: string, id: string): Promise<Residence> {
    const row = await this.db.client.residence.findFirst({ where: { id, unitId }, select: SELECT });
    if (!row) throw new NotFoundException('Unidade não encontrada.');
    return toResidence(row);
  }

  async save(
    unitId: string,
    id: string | null,
    input: ResidenceInput,
    grant: AccessGrant,
  ): Promise<Residence> {
    await this.features.assertGateUnit(unitId, grant);
    const before = id ? await this.find(unitId, id) : null;
    const data = { block: input.block, number: input.number };
    try {
      return await this.db.client.$transaction(async (tx) => {
        const row = id
          ? await tx.residence.update({ where: { id }, data, select: SELECT })
          : await tx.residence.create({
              data: { ...data, unitId, companyId: grant.companyId },
              select: SELECT,
            });
        const after = toResidence(row);
        await this.audit.record(
          {
            action: id ? 'residence.updated' : 'residence.created',
            resourceType: 'residence',
            resourceId: after.id,
            metadata: toAuditJson({ unitId, before, after }),
          },
          tx,
        );
        return after;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw duplicated('number', 'Já existe esta unidade neste condomínio.');
      }
      throw error;
    }
  }

  async remove(unitId: string, id: string, grant: AccessGrant): Promise<void> {
    await this.features.assertGateUnit(unitId, grant);
    const before = await this.find(unitId, id);
    const people = await this.db.client.resident.count({ where: { residenceId: id } });
    if (people > 0) throw inUse('A unidade tem pessoas cadastradas.');
    await this.db.client.$transaction(async (tx) => {
      await tx.residence.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'residence.deleted',
          resourceType: 'residence',
          resourceId: id,
          metadata: toAuditJson({ unitId, before }),
        },
        tx,
      );
    });
  }
}
