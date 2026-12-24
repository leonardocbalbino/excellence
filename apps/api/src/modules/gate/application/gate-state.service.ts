import { Injectable } from '@nestjs/common';
import { formatPlate } from '@excellence/shared';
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
    const visitor =
      !resident && enabled.includes('visitors')
        ? await this.db.client.visitor.findFirst({
            where: { id: personId, unitId: agent.unitId, ...currentVisit() },
            select: { faceFileId: true },
          })
        : null;
    const fileId = resident?.faceFileId ?? visitor?.faceFileId;
    if (!fileId) return null;
    return (await this.files.read(fileId)).content;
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
    if (enabled.includes('face') && enabled.includes('visitors')) {
      // Visitas agendadas também vão: o leitor só libera dentro do período gravado nele.
      const visitors = await this.db.client.visitor.findMany({
        where: { unitId, ...currentVisit(), faceHash: { not: null } },
        select: {
          id: true,
          deviceCode: true,
          name: true,
          faceHash: true,
          validFrom: true,
          validUntil: true,
        },
        orderBy: { validFrom: 'asc' },
      });
      for (const visitor of visitors) {
        people.push({
          id: visitor.id,
          code: visitor.deviceCode,
          name: visitor.name,
          kind: 'visitor',
          validFrom: visitor.validFrom.toISOString(),
          validUntil: visitor.validUntil.toISOString(),
          faceHash: visitor.faceHash,
        });
      }
    }
    if (enabled.includes('vehicle_tags')) {
      // Veículo entra como "pessoa" sem rosto, com a tag como cartão.
      const vehicles = await this.db.client.vehicle.findMany({
        where: { unitId, isActive: true, tag: { not: null } },
        select: { id: true, deviceCode: true, plate: true, tag: true },
        orderBy: { plate: 'asc' },
      });
      for (const vehicle of vehicles) {
        people.push({
          id: vehicle.id,
          code: vehicle.deviceCode,
          name: formatPlate(vehicle.plate),
          kind: 'vehicle',
          validFrom: null,
          validUntil: null,
          faceHash: null,
          cards: vehicle.tag ? [vehicle.tag] : [],
        });
      }
    }
    return people;
  }
}

/** Visita não cancelada e ainda não encerrada. */
function currentVisit() {
  return { cancelledAt: null, validUntil: { gt: new Date() } };
}
