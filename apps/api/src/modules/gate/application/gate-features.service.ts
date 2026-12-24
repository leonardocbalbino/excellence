import { Injectable, NotFoundException } from '@nestjs/common';
import {
  GATE_FEATURES,
  type GateFeature,
  type GateUnit,
  type UnitGateFeatures,
} from '@excellence/shared';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import { assertCompanyWide } from '../../access-control/application/access-rules';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { AuditService } from '../../audit/application/audit.service';
import { assertUnitInScope, gateDisabled, gateScope } from './gate-scope';

/** Ordem fixa do catálogo, para respostas estáveis. */
function sorted(features: Iterable<GateFeature>): GateFeature[] {
  const set = new Set(features);
  return GATE_FEATURES.filter((feature) => set.has(feature));
}

/**
 * Funções da portaria por condomínio (ADR 0025). Só quem tem `gate_features:manage` em
 * escopo de empresa liga ou desliga; a mudança vai para a auditoria do posto.
 */
@Injectable()
export class GateFeaturesService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly audit: AuditService,
  ) {}

  async enabled(unitId: string): Promise<GateFeature[]> {
    const rows = await this.db.client.unitGateFeature.findMany({
      where: { unitId },
      select: { feature: true },
    });
    return sorted(rows.map((row) => row.feature));
  }

  async get(unitId: string): Promise<UnitGateFeatures> {
    const unit = await this.db.client.unit.findUnique({
      where: { id: unitId },
      select: { id: true },
    });
    if (!unit) throw new NotFoundException('Posto de trabalho não encontrado.');
    return { unitId, enabled: await this.enabled(unitId) };
  }

  async set(unitId: string, wanted: GateFeature[], grant: AccessGrant): Promise<UnitGateFeatures> {
    assertCompanyWide(grant);
    const before = (await this.get(unitId)).enabled;
    const next = sorted(wanted);
    const added = next.filter((feature) => !before.includes(feature));
    const removed = before.filter((feature) => !next.includes(feature));
    if (added.length === 0 && removed.length === 0) return { unitId, enabled: before };
    await this.db.client.$transaction(async (tx) => {
      if (removed.length > 0) {
        await tx.unitGateFeature.deleteMany({ where: { unitId, feature: { in: removed } } });
      }
      if (added.length > 0) {
        await tx.unitGateFeature.createMany({
          data: added.map((feature) => ({
            companyId: grant.companyId,
            unitId,
            feature,
            enabledBy: grant.userId,
          })),
          skipDuplicates: true,
        });
      }
      await this.audit.record(
        {
          action: 'unit.gate_features_changed',
          resourceType: 'unit',
          resourceId: unitId,
          metadata: { before, after: next, added, removed },
        },
        tx,
      );
    });
    return { unitId, enabled: next };
  }

  /** Recusa operar pessoas num condomínio fora do escopo ou sem nenhuma função ligada. */
  async assertGateUnit(unitId: string, grant: AccessGrant): Promise<void> {
    assertUnitInScope(grant, unitId);
    const count = await this.db.client.unitGateFeature.count({ where: { unitId } });
    if (count === 0) throw gateDisabled();
  }

  /** Condomínios com portaria no escopo de quem consulta, com os totais de cada um. */
  async units(grant: AccessGrant): Promise<GateUnit[]> {
    const scope = gateScope(grant);
    const rows = await this.db.client.unit.findMany({
      where: {
        isActive: true,
        gateFeatures: { some: {} },
        ...(scope.companyWide ? {} : { id: { in: [...scope.unitIds] } }),
      },
      select: {
        id: true,
        name: true,
        gateFeatures: { select: { feature: true } },
        _count: { select: { residences: true, residents: { where: { isActive: true } } } },
      },
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      enabled: sorted(row.gateFeatures.map((f) => f.feature)),
      residences: row._count.residences,
      residents: row._count.residents,
    }));
  }
}
