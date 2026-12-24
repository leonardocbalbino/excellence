import { Injectable } from '@nestjs/common';
import { FilesService } from '../../files/application/files.service';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessPointConfig, PersonState } from '../domain/agent-protocol';
import type { AgentIdentity } from './gate-agents.service';
import { GateFeaturesService } from './gate-features.service';
import { GateSecrets } from './gate-secrets';

/**
 * Estado desejado de um agente (ADR 0026): os leitores dele e quem pode entrar no
 * condomínio. Roda no contexto da empresa do agente.
 */
@Injectable()
export class GateStateService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly features: GateFeaturesService,
    private readonly secrets: GateSecrets,
    private readonly files: FilesService,
  ) {}

  async forAgent(
    agent: AgentIdentity,
  ): Promise<{ accessPoints: AccessPointConfig[]; people: PersonState[] }> {
    const [points, enabled] = await Promise.all([
      this.db.client.accessPoint.findMany({
        where: { agentId: agent.id, enabled: true },
        orderBy: { name: 'asc' },
      }),
      this.features.enabled(agent.unitId),
    ]);
    const accessPoints = points.map((point) => ({
      id: point.id,
      name: point.name,
      driver: point.driver,
      host: point.host,
      port: point.port,
      username: point.username,
      password: this.secrets.open(point.passwordSealed),
      door: point.door,
    }));
    return { accessPoints, people: await this.people(agent.unitId, enabled) };
  }

  /**
   * Foto do rosto para o agente gravar no leitor. Só de quem está no estado desejado do
   * condomínio do próprio agente.
   */
  async face(agent: AgentIdentity, personId: string): Promise<Buffer | null> {
    if (!/^[0-9a-f-]{36}$/i.test(personId)) return null;
    const enabled = await this.features.enabled(agent.unitId);
    if (!enabled.includes('face')) return null;
    const resident = await this.db.client.resident.findFirst({
      where: { id: personId, unitId: agent.unitId, isActive: true },
      select: { faceFileId: true },
    });
    if (!resident?.faceFileId) return null;
    return (await this.files.read(resident.faceFileId)).content;
  }

  /** Quem pode entrar: só o que as funções ligadas no condomínio permitem. */
  async people(unitId: string, enabled: readonly string[]): Promise<PersonState[]> {
    const people: PersonState[] = [];
    if (enabled.includes('face')) {
      const residents = await this.db.client.resident.findMany({
        where: { unitId, isActive: true, faceHash: { not: null } },
        select: { id: true, deviceCode: true, name: true, kind: true, faceHash: true },
        orderBy: { name: 'asc' },
      });
      for (const resident of residents) {
        people.push({
          id: resident.id,
          code: resident.deviceCode,
          name: resident.name,
          kind: resident.kind === 'staff' || resident.kind === 'provider' ? 'staff' : 'resident',
          validFrom: null,
          validUntil: null,
          faceHash: resident.faceHash,
        });
      }
    }
    return people;
  }
}
