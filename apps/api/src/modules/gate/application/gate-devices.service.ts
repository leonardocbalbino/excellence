import { Injectable, NotFoundException } from '@nestjs/common';
import {
  type AccessEvent,
  type AccessPoint,
  type accessPointInputSchema,
  type AccessPointStatus,
  type GateAgent,
  type GateAgentToken,
} from '@excellence/shared';
import type { z } from 'zod';
import { generateOpaqueToken, sha256 } from '../../../common/crypto/tokens';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { AuditService } from '../../audit/application/audit.service';
import { inUse, invalidReference } from '../../organization/application/catalog-rules';
import { AccessEventsService } from './access-events.service';
import { AgentGateway, AgentOfflineError } from './agent-gateway';
import { GateChanges } from './gate-changes';
import { GateFeaturesService } from './gate-features.service';
import { agentOffline, assertUnitInScope, deviceFailed, gateScope, unitWhere } from './gate-scope';
import { GateSecrets } from './gate-secrets';

type AccessPointInput = z.output<typeof accessPointInputSchema>;

const AGENT_SELECT = {
  id: true,
  unitId: true,
  name: true,
  version: true,
  hostname: true,
  lastSeenAt: true,
  createdAt: true,
  _count: { select: { accessPoints: true } },
} as const;

const POINT_SELECT = {
  id: true,
  unitId: true,
  agentId: true,
  name: true,
  driver: true,
  host: true,
  port: true,
  username: true,
  passwordSealed: true,
  door: true,
  enabled: true,
  agent: { select: { id: true, name: true } },
} as const;

interface PointRow {
  id: string;
  unitId: string;
  agentId: string;
  name: string;
  driver: AccessPoint['driver'];
  host: string | null;
  port: number;
  username: string | null;
  passwordSealed: string | null;
  door: number;
  enabled: boolean;
  agent: { id: string; name: string };
}

/**
 * Agentes e leitores dos condomínios (ADR 0026), e os comandos para eles (abrir, regravar).
 * Cadastrar exige `gate_devices:manage`; abrir exige `gate:open`; ambos no escopo do posto.
 */
@Injectable()
export class GateDevicesService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly audit: AuditService,
    private readonly features: GateFeaturesService,
    private readonly gateway: AgentGateway,
    private readonly changes: GateChanges,
    private readonly secrets: GateSecrets,
    private readonly events: AccessEventsService,
  ) {}

  // ─── Agentes ───

  async agents(unitId: string, grant: AccessGrant): Promise<GateAgent[]> {
    assertUnitInScope(grant, unitId);
    const rows = await this.db.client.gateAgent.findMany({
      where: { unitId },
      select: AGENT_SELECT,
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => this.toAgent(row));
  }

  async createAgent(unitId: string, name: string, grant: AccessGrant): Promise<GateAgentToken> {
    await this.features.assertGateUnit(unitId, grant);
    const secret = generateOpaqueToken(24);
    return this.db.client.$transaction(async (tx) => {
      const row = await tx.gateAgent.create({
        data: {
          companyId: grant.companyId,
          unitId,
          name,
          tokenHash: sha256(secret),
          createdBy: grant.userId,
        },
        select: AGENT_SELECT,
      });
      await this.audit.record(
        {
          action: 'gate.agent_created',
          resourceType: 'gate_agent',
          resourceId: row.id,
          metadata: { unitId, name },
        },
        tx,
      );
      return { agent: this.toAgent(row), token: `agt_${row.id}.${secret}` };
    });
  }

  async updateAgent(id: string, name: string, grant: AccessGrant): Promise<GateAgent> {
    const before = await this.findAgent(id, grant);
    const row = await this.db.client.gateAgent.update({
      where: { id },
      data: { name },
      select: AGENT_SELECT,
    });
    await this.audit.record({
      action: 'gate.agent_updated',
      resourceType: 'gate_agent',
      resourceId: id,
      metadata: { before: before.name, after: name },
    });
    return this.toAgent(row);
  }

  /** Troca o token: o agente atual desconecta e só volta com o token novo. */
  async rotateToken(id: string, grant: AccessGrant): Promise<GateAgentToken> {
    await this.findAgent(id, grant);
    const secret = generateOpaqueToken(24);
    const row = await this.db.client.gateAgent.update({
      where: { id },
      data: { tokenHash: sha256(secret) },
      select: AGENT_SELECT,
    });
    await this.audit.record({
      action: 'gate.agent_token_rotated',
      resourceType: 'gate_agent',
      resourceId: id,
    });
    this.gateway.disconnect(id);
    return { agent: this.toAgent(row), token: `agt_${row.id}.${secret}` };
  }

  async removeAgent(id: string, grant: AccessGrant): Promise<void> {
    const agent = await this.findAgent(id, grant);
    if (agent._count.accessPoints > 0) {
      throw inUse('Exclua antes os leitores ligados a este agente.');
    }
    await this.db.client.$transaction(async (tx) => {
      await tx.gateAgent.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'gate.agent_removed',
          resourceType: 'gate_agent',
          resourceId: id,
          metadata: { unitId: agent.unitId, name: agent.name },
        },
        tx,
      );
    });
    this.gateway.disconnect(id);
  }

  // ─── Leitores ───

  async accessPoints(unitId: string, grant: AccessGrant): Promise<AccessPoint[]> {
    assertUnitInScope(grant, unitId);
    const rows = await this.db.client.accessPoint.findMany({
      where: { unitId },
      select: POINT_SELECT,
      orderBy: { name: 'asc' },
    });
    return rows.map((row) => this.toPoint(row));
  }

  async saveAccessPoint(
    id: string | null,
    unitId: string | null,
    input: AccessPointInput,
    grant: AccessGrant,
  ): Promise<AccessPoint> {
    const before = id ? await this.findPoint(id, grant) : null;
    const targetUnit = before?.unitId ?? unitId;
    if (!targetUnit) throw new NotFoundException('Condomínio não informado.');
    await this.features.assertGateUnit(targetUnit, grant);
    const agent = await this.db.client.gateAgent.findFirst({
      where: { id: input.agentId, unitId: targetUnit },
      select: { id: true },
    });
    if (!agent) throw invalidReference('agentId', 'Agente não encontrado neste condomínio.');
    const data = {
      agentId: input.agentId,
      name: input.name,
      driver: input.driver,
      host: input.host,
      port: input.port,
      username: input.username,
      door: input.door,
      enabled: input.enabled,
      // Vazio na edição mantém a senha; no cadastro, sem senha.
      ...(input.password ? { passwordSealed: this.secrets.seal(input.password) } : {}),
    };
    const row = await this.db.client.$transaction(async (tx) => {
      const saved = before
        ? await tx.accessPoint.update({ where: { id: before.id }, data, select: POINT_SELECT })
        : await tx.accessPoint.create({
            data: { ...data, companyId: grant.companyId, unitId: targetUnit },
            select: POINT_SELECT,
          });
      const { passwordSealed: _omit, ...audited } = saved;
      await this.audit.record(
        {
          action: before ? 'gate.access_point_updated' : 'gate.access_point_created',
          resourceType: 'access_point',
          resourceId: saved.id,
          metadata: {
            ...audited,
            agent: audited.agent.name,
            passwordChanged: Boolean(input.password),
          },
        },
        tx,
      );
      return saved;
    });
    this.changes.unitChanged(targetUnit);
    return this.toPoint(row);
  }

  async removeAccessPoint(id: string, grant: AccessGrant): Promise<void> {
    const point = await this.findPoint(id, grant);
    await this.db.client.$transaction(async (tx) => {
      await tx.accessPoint.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'gate.access_point_removed',
          resourceType: 'access_point',
          resourceId: id,
          metadata: { unitId: point.unitId, name: point.name },
        },
        tx,
      );
    });
    this.changes.unitChanged(point.unitId);
  }

  /** Apaga o que o agente acha que já gravou e regrava todas as pessoas no leitor. */
  async resync(id: string, grant: AccessGrant): Promise<void> {
    const point = await this.findPoint(id, grant);
    const result = await this.command(point, 'resync');
    if (!result.ok) throw deviceFailed(result.error ?? 'O agente não conseguiu regravar o leitor.');
    await this.audit.record({
      action: 'gate.access_point_resynced',
      resourceType: 'access_point',
      resourceId: id,
    });
  }

  /** Abertura pela portaria remota. Fica no histórico de acessos e na auditoria. */
  async open(id: string, grant: AccessGrant): Promise<AccessEvent> {
    const point = await this.findPoint(id, grant);
    if (!point.enabled) throw deviceFailed('Este leitor está desativado.');
    const result = await this.command(point, 'door.open');
    if (!result.ok) throw deviceFailed(result.error ?? 'O leitor não abriu.');
    const eventId = await this.events.recordRemoteOpen({
      unitId: point.unitId,
      accessPointId: point.id,
      userId: grant.userId,
      snapshot: result.data?.snapshot,
    });
    await this.audit.record({
      action: 'gate.door_opened',
      resourceType: 'access_point',
      resourceId: point.id,
      metadata: { unitId: point.unitId, name: point.name, eventId },
    });
    return this.events.get(eventId);
  }

  // ─── interno ───

  private async command(point: PointRow, cmd: 'door.open' | 'resync') {
    try {
      return await this.gateway.request(point.agentId, cmd, { accessPointId: point.id });
    } catch (error) {
      if (error instanceof AgentOfflineError) throw agentOffline(error.message);
      throw error;
    }
  }

  private async findAgent(id: string, grant: AccessGrant) {
    const row = await this.db.client.gateAgent.findFirst({
      where: { id, ...unitWhere(gateScope(grant)) },
      select: AGENT_SELECT,
    });
    if (!row) throw new NotFoundException('Agente não encontrado.');
    return row;
  }

  private async findPoint(id: string, grant: AccessGrant): Promise<PointRow> {
    const row = await this.db.client.accessPoint.findFirst({
      where: { id, ...unitWhere(gateScope(grant)) },
      select: POINT_SELECT,
    });
    if (!row) throw new NotFoundException('Leitor não encontrado.');
    return row;
  }

  private toAgent(row: {
    id: string;
    unitId: string;
    name: string;
    version: string | null;
    hostname: string | null;
    lastSeenAt: Date | null;
    createdAt: Date;
    _count: { accessPoints: number };
  }): GateAgent {
    return {
      id: row.id,
      unitId: row.unitId,
      name: row.name,
      online: this.gateway.isOnline(row.id),
      version: row.version,
      hostname: row.hostname,
      lastSeenAt: row.lastSeenAt?.toISOString() ?? null,
      accessPoints: row._count.accessPoints,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private toPoint(row: PointRow): AccessPoint {
    const agentOnline = this.gateway.isOnline(row.agentId);
    const reported = agentOnline ? this.gateway.accessPointStatus(row.agentId, row.id) : null;
    const status: AccessPointStatus = {
      agentOnline,
      online: reported?.online ?? false,
      synced: reported?.synced ?? 0,
      pending: reported?.pending ?? 0,
      error: reported?.error ?? null,
      lastSyncAt: reported?.lastSyncAt ?? null,
    };
    return {
      id: row.id,
      unitId: row.unitId,
      agent: row.agent,
      name: row.name,
      driver: row.driver,
      host: row.host,
      port: row.port,
      username: row.username,
      hasPassword: Boolean(row.passwordSealed),
      door: row.door,
      enabled: row.enabled,
      status,
    };
  }
}
