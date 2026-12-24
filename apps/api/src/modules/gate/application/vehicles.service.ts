import { Injectable, NotFoundException } from '@nestjs/common';
import {
  residenceLabel,
  type Vehicle,
  type vehicleInputSchema,
  type vehicleListQuerySchema,
  type vehicleTagInputSchema,
} from '@excellence/shared';
import type { z } from 'zod';
import { isPrismaKnownError } from '../../../common/errors/prisma-errors';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { AuditService, toAuditJson } from '../../audit/application/audit.service';
import { invalidReference } from '../../organization/application/catalog-rules';
import { newDeviceCode } from '../domain/device-code';
import { GateChanges } from './gate-changes';
import { GateFeaturesService } from './gate-features.service';
import {
  assertUnitInScope,
  gateScope,
  personWhere,
  residenceFilter,
  residenceOnly,
} from './gate-scope';

type VehicleInput = z.output<typeof vehicleInputSchema>;
type TagInput = z.output<typeof vehicleTagInputSchema>;
type ListQuery = z.output<typeof vehicleListQuerySchema>;

const SELECT = {
  id: true,
  plate: true,
  brand: true,
  model: true,
  color: true,
  notes: true,
  isActive: true,
  tag: true,
  tagActivatedAt: true,
  createdAt: true,
  unit: { select: { id: true, name: true } },
  residence: { select: { id: true, block: true, number: true } },
  resident: { select: { id: true, name: true } },
} as const;

interface Row {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
  color: string | null;
  notes: string | null;
  isActive: boolean;
  tag: string | null;
  tagActivatedAt: Date | null;
  createdAt: Date;
  unit: { id: string; name: string };
  residence: { id: string; block: string | null; number: string } | null;
  resident: { id: string; name: string } | null;
}

function toVehicle(row: Row): Vehicle {
  return {
    id: row.id,
    unit: row.unit,
    residence: row.residence
      ? { id: row.residence.id, label: residenceLabel(row.residence.block, row.residence.number) }
      : null,
    resident: row.resident,
    plate: row.plate,
    brand: row.brand,
    model: row.model,
    color: row.color,
    notes: row.notes,
    isActive: row.isActive,
    tag: row.tag,
    tagActivatedAt: row.tagActivatedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return isPrismaKnownError(error) && error.code === 'P2002';
}

const plateTaken = () =>
  invalidReference('plate', 'Esta placa já está cadastrada neste condomínio.');
const tagTaken = () => invalidReference('tag', 'Esta tag já está em outro veículo do condomínio.');

/**
 * Veículos e tags (ADR 0029). Quem cuida da portaria cadastra o veículo e ativa a tag; a
 * tag vai para os leitores como cartão do código do veículo (prefixo 3).
 */
@Injectable()
export class VehiclesService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly features: GateFeaturesService,
    private readonly changes: GateChanges,
  ) {}

  async list(query: ListQuery, grant: AccessGrant): Promise<Vehicle[]> {
    await this.features.assertPeopleAccess(query.unitId, grant);
    const rows = await this.db.client.vehicle.findMany({
      where: {
        unitId: query.unitId,
        ...residenceFilter(gateScope(grant), query.unitId),
        ...(query.residenceId ? { residenceId: query.residenceId } : {}),
        ...(query.includeInactive ? {} : { isActive: true }),
      },
      select: SELECT,
      orderBy: { plate: 'asc' },
    });
    return rows.map(toVehicle);
  }

  async get(id: string, grant: AccessGrant): Promise<Vehicle> {
    const row = await this.db.client.vehicle.findFirst({
      where: { id, ...personWhere(gateScope(grant)) },
      select: SELECT,
    });
    if (!row) throw new NotFoundException('Veículo não encontrado.');
    return toVehicle(row);
  }

  async save(id: string | null, input: VehicleInput, grant: AccessGrant): Promise<Vehicle> {
    const before = id ? await this.get(id, grant) : null;
    if (before && before.unit.id !== input.unitId) {
      throw invalidReference('unitId', 'O veículo não pode mudar de condomínio. Cadastre outro.');
    }
    const scope = gateScope(grant);
    if (residenceOnly(scope, input.unitId)) {
      // Morador cadastra só veículos da própria unidade; a tag fica com a portaria (ADR 0031).
      await this.features.assertPeopleAccess(input.unitId, grant);
      if (!input.residenceId || !scope.residenceIds.includes(input.residenceId)) {
        throw invalidReference('residenceId', 'Escolha a sua unidade.');
      }
    } else {
      await this.features.assertGateUnit(input.unitId, grant);
    }
    await this.features.assertFeature(input.unitId, 'vehicle_tags');
    if (input.residenceId) {
      const residence = await this.db.client.residence.findFirst({
        where: { id: input.residenceId, unitId: input.unitId },
        select: { id: true },
      });
      if (!residence) {
        throw invalidReference('residenceId', 'Unidade não encontrada neste condomínio.');
      }
    }
    if (input.residentId) {
      const resident = await this.db.client.resident.findFirst({
        where: { id: input.residentId, unitId: input.unitId },
        select: { id: true },
      });
      if (!resident)
        throw invalidReference('residentId', 'Pessoa não encontrada neste condomínio.');
    }
    const data = {
      residenceId: input.residenceId ?? null,
      residentId: input.residentId ?? null,
      plate: input.plate,
      brand: input.brand,
      model: input.model,
      color: input.color,
      notes: input.notes,
      isActive: input.isActive,
    };
    const samePlate = await this.db.client.vehicle.findFirst({
      where: { unitId: input.unitId, plate: input.plate, ...(id ? { id: { not: id } } : {}) },
      select: { id: true },
    });
    if (samePlate) throw plateTaken();
    const deviceCode = id ? '' : await this.freeDeviceCode(input.unitId);
    try {
      const saved = await this.db.client.$transaction(async (tx) => {
        const row = id
          ? await tx.vehicle.update({ where: { id }, data, select: SELECT })
          : await tx.vehicle.create({
              data: { ...data, unitId: input.unitId, companyId: grant.companyId, deviceCode },
              select: SELECT,
            });
        const after = toVehicle(row);
        await this.audit.record(
          {
            action: id ? 'vehicle.updated' : 'vehicle.created',
            resourceType: 'vehicle',
            resourceId: after.id,
            metadata: toAuditJson({ before, after }),
          },
          tx,
        );
        return after;
      });
      this.changes.unitChanged(saved.unit.id);
      return saved;
    } catch (error) {
      // Dois cadastros da mesma placa ao mesmo tempo.
      if (isUniqueViolation(error)) throw plateTaken();
      throw error;
    }
  }

  /** Ativa ou troca a tag. A mesma tag não vale para dois veículos do condomínio. */
  async activateTag(id: string, input: TagInput, grant: AccessGrant): Promise<Vehicle> {
    const before = await this.get(id, grant);
    // Ativar tag é da portaria: exige o condomínio inteiro no escopo.
    assertUnitInScope(grant, before.unit.id);
    await this.features.assertFeature(before.unit.id, 'vehicle_tags');
    if (before.tag === input.tag) return before;
    const sameTag = await this.db.client.vehicle.findFirst({
      where: { unitId: before.unit.id, tag: input.tag, id: { not: id } },
      select: { id: true },
    });
    if (sameTag) throw tagTaken();
    try {
      const saved = await this.db.client.$transaction(async (tx) => {
        const row = await tx.vehicle.update({
          where: { id },
          data: { tag: input.tag, tagActivatedAt: new Date() },
          select: SELECT,
        });
        await this.audit.record(
          {
            action: 'vehicle.tag_activated',
            resourceType: 'vehicle',
            resourceId: id,
            metadata: { previous: before.tag, tag: input.tag },
          },
          tx,
        );
        return toVehicle(row);
      });
      this.changes.unitChanged(saved.unit.id);
      return saved;
    } catch (error) {
      if (isUniqueViolation(error)) throw tagTaken();
      throw error;
    }
  }

  async removeTag(id: string, grant: AccessGrant): Promise<Vehicle> {
    const before = await this.get(id, grant);
    assertUnitInScope(grant, before.unit.id);
    if (!before.tag) return before;
    const saved = await this.db.client.$transaction(async (tx) => {
      const row = await tx.vehicle.update({
        where: { id },
        data: { tag: null, tagActivatedAt: null },
        select: SELECT,
      });
      await this.audit.record(
        {
          action: 'vehicle.tag_removed',
          resourceType: 'vehicle',
          resourceId: id,
          metadata: { previous: before.tag },
        },
        tx,
      );
      return toVehicle(row);
    });
    this.changes.unitChanged(saved.unit.id);
    return saved;
  }

  private async freeDeviceCode(unitId: string): Promise<string> {
    for (;;) {
      const code = newDeviceCode('vehicle');
      const taken = await this.db.client.vehicle.findFirst({
        where: { unitId, deviceCode: code },
        select: { id: true },
      });
      if (!taken) return code;
    }
  }
}
