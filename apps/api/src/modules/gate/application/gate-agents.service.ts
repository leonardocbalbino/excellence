import { Injectable } from '@nestjs/common';
import { safeEqual, sha256 } from '../../../common/crypto/tokens';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { parseAgentToken } from '../domain/device-code';

/** O que o gateway sabe do agente conectado. */
export interface AgentIdentity {
  id: string;
  companyId: string;
  unitId: string;
  name: string;
  createdBy: string;
}

/**
 * Identidade dos agentes (ADR 0026). Usa o client sem filtro de empresa: o agente chega sem
 * sessão de usuário, e é o token que diz de qual empresa e condomínio ele é.
 */
@Injectable()
export class GateAgentsService {
  constructor(private readonly prisma: PrismaService) {}

  async verifyToken(raw: string | undefined): Promise<AgentIdentity | null> {
    const parsed = parseAgentToken(raw);
    if (!parsed) return null;
    const agent = await this.prisma.gateAgent.findUnique({
      where: { id: parsed.id },
      select: {
        id: true,
        companyId: true,
        unitId: true,
        name: true,
        createdBy: true,
        tokenHash: true,
        unit: { select: { isActive: true } },
      },
    });
    if (!agent || !agent.unit.isActive || !safeEqual(agent.tokenHash, sha256(parsed.secret))) {
      return null;
    }
    return {
      id: agent.id,
      companyId: agent.companyId,
      unitId: agent.unitId,
      name: agent.name,
      createdBy: agent.createdBy,
    };
  }

  async touch(id: string, data: { version?: string; hostname?: string }): Promise<void> {
    await this.prisma.gateAgent.update({
      where: { id },
      data: { ...data, lastSeenAt: new Date() },
      select: { id: true },
    });
  }
}
