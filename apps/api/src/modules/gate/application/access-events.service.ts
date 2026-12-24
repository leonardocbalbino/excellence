import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import {
  type AccessEvent,
  type accessEventListQuerySchema,
  type AccessEventResult,
  type AccessMethod,
  formatPlate,
  residenceLabel,
  VISITOR_KIND_LABELS,
  type VisitorKind,
} from '@excellence/shared';
import type { z } from 'zod';
import { RequestContext } from '../../../common/context/request-context';
import { isPrismaKnownError } from '../../../common/errors/prisma-errors';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { FilesService } from '../../files/application/files.service';
import type { AgentEvent } from '../domain/agent-protocol';
import type { AgentIdentity } from './gate-agents.service';
import { canSeeUnit, gateScope } from './gate-scope';
import { GateFeaturesService } from './gate-features.service';

type ListQuery = z.output<typeof accessEventListQuerySchema>;

const MAX_SNAPSHOT_BYTES = 2 * 1024 * 1024;

const SELECT = {
  id: true,
  result: true,
  method: true,
  personCode: true,
  detail: true,
  snapshotFileId: true,
  occurredAt: true,
  unit: { select: { id: true, name: true } },
  accessPoint: { select: { id: true, name: true } },
  resident: {
    select: {
      id: true,
      name: true,
      residence: { select: { block: true, number: true } },
    },
  },
  visitor: {
    select: {
      id: true,
      name: true,
      kind: true,
      residence: { select: { block: true, number: true } },
    },
  },
  vehicle: {
    select: {
      id: true,
      plate: true,
      model: true,
      residence: { select: { block: true, number: true } },
    },
  },
  openedByUser: { select: { id: true, name: true } },
} as const;

interface Row {
  id: string;
  result: AccessEventResult;
  method: AccessMethod;
  personCode: string | null;
  detail: string | null;
  snapshotFileId: string | null;
  occurredAt: Date;
  unit: { id: string; name: string };
  accessPoint: { id: string; name: string } | null;
  resident: {
    id: string;
    name: string;
    residence: { block: string | null; number: string } | null;
  } | null;
  visitor: {
    id: string;
    name: string;
    kind: VisitorKind;
    residence: { block: string | null; number: string } | null;
  } | null;
  vehicle: {
    id: string;
    plate: string;
    model: string | null;
    residence: { block: string | null; number: string } | null;
  } | null;
  openedByUser: { id: string; name: string } | null;
}

function subjectOf(row: Row): AccessEvent['subject'] {
  const place = (residence: { block: string | null; number: string } | null) =>
    residence ? residenceLabel(residence.block, residence.number) : null;
  if (row.resident) {
    return {
      id: row.resident.id,
      kind: 'resident',
      name: row.resident.name,
      detail: place(row.resident.residence),
    };
  }
  if (row.visitor) {
    const label = VISITOR_KIND_LABELS[row.visitor.kind];
    const residence = place(row.visitor.residence);
    return {
      id: row.visitor.id,
      kind: 'visitor',
      name: row.visitor.name,
      detail: residence ? `${label} · ${residence}` : label,
    };
  }
  if (row.vehicle) {
    const residence = place(row.vehicle.residence);
    const detail = [row.vehicle.model, residence].filter(Boolean).join(' · ');
    return {
      id: row.vehicle.id,
      kind: 'vehicle',
      name: formatPlate(row.vehicle.plate),
      detail: detail || null,
    };
  }
  return null;
}

/** Foto do momento: só JPEG de tamanho razoável (o resto é descartado, o evento fica). */
export function decodeSnapshot(base64: string | null | undefined): Buffer | null {
  if (!base64) return null;
  const bytes = Buffer.from(base64, 'base64');
  const isJpeg = bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  return isJpeg && bytes.length <= MAX_SNAPSHOT_BYTES ? bytes : null;
}

/**
 * Eventos de acesso (ADR 0026): gravados pelo agente (leitor) ou pela abertura remota.
 * Imutáveis; o id vem do agente, então o reenvio da fila offline não duplica.
 */
@Injectable()
export class AccessEventsService {
  private readonly logger = new Logger(AccessEventsService.name);

  constructor(
    private readonly db: TenantPrismaService,
    private readonly files: FilesService,
    private readonly features: GateFeaturesService,
  ) {}

  /** Evento vindo do agente. Roda no contexto da empresa do agente. */
  async ingest(agent: AgentIdentity, id: string, event: AgentEvent): Promise<void> {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return;
    const point = await this.db.client.accessPoint.findFirst({
      // O leitor precisa ser deste agente: um agente não grava eventos de outro condomínio.
      where: { id: event.accessPointId, agentId: agent.id },
      select: { id: true, unitId: true },
    });
    if (!point) return;
    if (await this.db.client.accessEvent.findUnique({ where: { id }, select: { id: true } })) {
      return;
    }
    const code = event.personCode ? event.personCode.slice(0, 40) : null;
    const resident = code
      ? await this.db.client.resident.findFirst({
          where: { unitId: point.unitId, deviceCode: code },
          select: { id: true },
        })
      : null;
    const visitor =
      code && !resident
        ? await this.db.client.visitor.findFirst({
            where: { unitId: point.unitId, deviceCode: code },
            select: { id: true },
          })
        : null;
    const vehicle =
      code && !resident && !visitor
        ? await this.db.client.vehicle.findFirst({
            where: { unitId: point.unitId, deviceCode: code },
            select: { id: true },
          })
        : null;
    const occurredAt = new Date(event.occurredAt);
    await this.insert({
      id,
      unitId: point.unitId,
      accessPointId: point.id,
      residentId: resident?.id ?? null,
      visitorId: visitor?.id ?? null,
      vehicleId: vehicle?.id ?? null,
      result: event.result,
      method: event.method,
      personCode: code,
      detail:
        event.detail?.slice(0, 300) ??
        (code && !resident && !visitor && !vehicle
          ? `Código ${code} não cadastrado no sistema`
          : null),
      snapshot: decodeSnapshot(event.snapshot),
      openedBy: null,
      occurredAt: Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt,
    });
  }

  /** Abertura pela portaria remota: o evento tem quem abriu e a foto, se o leitor tirou. */
  async recordRemoteOpen(input: {
    unitId: string;
    accessPointId: string;
    userId: string;
    snapshot: string | null | undefined;
  }): Promise<string> {
    const id = randomUUID();
    await this.insert({
      id,
      unitId: input.unitId,
      accessPointId: input.accessPointId,
      residentId: null,
      visitorId: null,
      vehicleId: null,
      result: 'granted',
      method: 'remote',
      personCode: null,
      detail: null,
      snapshot: decodeSnapshot(input.snapshot),
      openedBy: input.userId,
      occurredAt: new Date(),
    });
    return id;
  }

  async list(query: ListQuery, grant: AccessGrant): Promise<AccessEvent[]> {
    await this.features.assertPeopleAccess(query.unitId, grant);
    const scope = gateScope(grant);
    const own = { residenceId: { in: [...scope.residenceIds] } };
    const rows = await this.db.client.accessEvent.findMany({
      where: {
        unitId: query.unitId,
        // Quem mora vê só os acessos das pessoas, visitas e veículos da unidade (ADR 0031).
        ...(canSeeUnit(scope, query.unitId)
          ? {}
          : { OR: [{ resident: own }, { visitor: own }, { vehicle: own }] }),
        ...(query.accessPointId ? { accessPointId: query.accessPointId } : {}),
        ...(query.result ? { result: query.result } : {}),
        ...(query.before ? { occurredAt: { lt: new Date(query.before) } } : {}),
      },
      select: SELECT,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: query.limit,
    });
    return Promise.all(rows.map((row) => this.toEvent(row)));
  }

  async get(id: string): Promise<AccessEvent> {
    const row = await this.db.client.accessEvent.findUniqueOrThrow({
      where: { id },
      select: SELECT,
    });
    return this.toEvent(row);
  }

  private async toEvent(row: Row): Promise<AccessEvent> {
    const snapshotUrl = row.snapshotFileId
      ? ((await this.files.createDownloadLink(row.snapshotFileId, 'inline').catch(() => null))
          ?.url ?? null)
      : null;
    return {
      id: row.id,
      unit: row.unit,
      accessPoint: row.accessPoint,
      subject: subjectOf(row),
      result: row.result,
      method: row.method,
      detail: row.detail,
      openedBy: row.openedByUser,
      snapshotUrl,
      occurredAt: row.occurredAt.toISOString(),
    };
  }

  private async insert(input: {
    id: string;
    unitId: string;
    accessPointId: string;
    residentId: string | null;
    visitorId: string | null;
    vehicleId: string | null;
    result: AccessEventResult;
    method: AccessMethod;
    personCode: string | null;
    detail: string | null;
    snapshot: Buffer | null;
    openedBy: string | null;
    occurredAt: Date;
  }): Promise<void> {
    const { snapshot, ...data } = input;
    let snapshotFileId: string | null = null;
    if (snapshot) {
      snapshotFileId = await this.files
        .store({
          purpose: 'gate_snapshot',
          contentType: 'image/jpeg',
          content: snapshot,
          originalName: `acesso-${input.id}.jpg`,
        })
        .catch((error: unknown) => {
          // Sem a foto o evento ainda vale: o storage fora do ar não pode perder o acesso.
          this.logger.warn({ err: error }, 'Falha ao guardar a foto do acesso');
          return null;
        });
    }
    try {
      await this.db.client.accessEvent.create({
        data: { ...data, snapshotFileId, companyId: RequestContext.require().companyId },
      });
    } catch (error) {
      // Reenvio concorrente do mesmo evento: já está gravado.
      if (isPrismaKnownError(error) && error.code === 'P2002') return;
      throw error;
    }
  }
}
