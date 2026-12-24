import { randomUUID } from 'node:crypto';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { WebSocket, WebSocketServer } from 'ws';
import { API_PREFIX } from '../../../api-prefix';
import { RequestContext } from '../../../common/context/request-context';
import type {
  AccessPointStatus,
  AgentMessage,
  CloudMessage,
  PersonState,
} from '../domain/agent-protocol';
import { AccessEventsService } from './access-events.service';
import { type AgentIdentity, GateAgentsService } from './gate-agents.service';
import { GateChanges } from './gate-changes';
import { GateStateService } from './gate-state.service';

export const AGENT_WS_PATH = `/${API_PREFIX}/gate/agent/ws`;

interface Conn {
  agent: AgentIdentity;
  ws: WebSocket;
  alive: boolean;
  status: Map<string, AccessPointStatus>;
  lastSeenWrite: number;
  /** Pessoas do último estado enviado, para mostrar o nome nas falhas de gravação. */
  people: Map<string, PersonState>;
}

interface Pending {
  resolve: (value: Extract<AgentMessage, { type: 'result' }>) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export class AgentOfflineError extends Error {
  constructor(message = 'O agente do condomínio está desconectado.') {
    super(message);
    this.name = 'AgentOfflineError';
  }
}

/**
 * Ponto de entrada dos agentes locais (ADR 0026). Mantém as conexões, envia o estado
 * desejado, executa comandos (abrir porta) e recebe os eventos de acesso.
 *
 * Fica em memória: a API roda num processo só (PM2 fork). Com mais instâncias, cada agente
 * conecta numa delas e os comandos precisariam de um canal entre instâncias (ex.: Redis).
 */
@Injectable()
export class AgentGateway implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AgentGateway.name);
  private readonly conns = new Map<string, Conn>();
  private readonly pending = new Map<string, Pending>();
  private readonly debounce = new Map<string, NodeJS.Timeout>();
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 8 * 1024 * 1024 });
  private timers: NodeJS.Timeout[] = [];
  private server: Server | null = null;
  private readonly onUpgradeBound = (req: IncomingMessage, socket: Duplex, head: Buffer) =>
    void this.onUpgrade(req, socket, head);

  constructor(
    private readonly adapterHost: HttpAdapterHost,
    private readonly agents: GateAgentsService,
    private readonly state: GateStateService,
    private readonly events: AccessEventsService,
    changes: GateChanges,
  ) {
    changes.subscribe((unitId) => {
      this.notifyUnit(unitId);
    });
  }

  onApplicationBootstrap(): void {
    // Sem adaptador HTTP (ex.: testes de módulo), não há onde receber os agentes.
    const adapter = this.adapterHost.httpAdapter as HttpAdapterHost['httpAdapter'] | undefined;
    const server = adapter?.getHttpServer() as Server | undefined;
    if (!server || typeof server.on !== 'function') return;
    this.server = server;
    server.on('upgrade', this.onUpgradeBound);
    // Derruba conexões mortas (internet do condomínio caiu sem fechar o socket).
    this.timers.push(
      setInterval(() => {
        for (const conn of this.conns.values()) {
          if (!conn.alive) conn.ws.terminate();
          else {
            conn.alive = false;
            conn.ws.ping();
          }
        }
      }, 25_000),
    );
    // Reenvia o estado de tempos em tempos: tira visitantes cuja validade venceu.
    this.timers.push(
      setInterval(() => {
        this.pushAll();
      }, 5 * 60_000),
    );
  }

  onApplicationShutdown(): void {
    this.timers.forEach(clearInterval);
    this.server?.off('upgrade', this.onUpgradeBound);
    for (const conn of this.conns.values()) conn.ws.close(1001, 'server shutdown');
    this.wss.close();
  }

  isOnline(agentId: string): boolean {
    return this.conns.has(agentId);
  }

  accessPointStatus(agentId: string, accessPointId: string): AccessPointStatus | null {
    return this.conns.get(agentId)?.status.get(accessPointId) ?? null;
  }

  /** Nome de quem o leitor recusou, a partir do último estado enviado. */
  personName(agentId: string, personId: string): string | null {
    return this.conns.get(agentId)?.people.get(personId)?.name ?? null;
  }

  /** Algo mudou no condomínio (pessoas, leitores, funções): reenvia o estado aos agentes. */
  notifyUnit(unitId: string): void {
    clearTimeout(this.debounce.get(unitId));
    this.debounce.set(
      unitId,
      setTimeout(() => {
        this.debounce.delete(unitId);
        for (const conn of this.conns.values()) {
          if (conn.agent.unitId === unitId) void this.pushState(conn);
        }
      }, 300),
    );
  }

  /** Agente revogado ou excluído: fecha a conexão na hora. */
  disconnect(agentId: string): void {
    this.conns.get(agentId)?.ws.close(4001, 'revoked');
  }

  /** Envia um comando e aguarda a resposta do agente. */
  request(
    agentId: string,
    cmd: 'door.open' | 'resync',
    args: { accessPointId: string },
    timeoutMs = 10_000,
  ): Promise<Extract<AgentMessage, { type: 'result' }>> {
    const conn = this.conns.get(agentId);
    if (!conn) return Promise.reject(new AgentOfflineError());
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new AgentOfflineError('O agente do condomínio não respondeu a tempo.'));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.send(conn, { type: 'cmd', id, cmd, args });
    });
  }

  // ─── interno ───

  private async onUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    // Outros upgrades (se algum dia existirem) não são deste gateway.
    if (url.pathname !== AGENT_WS_PATH) return;
    const header = req.headers.authorization ?? '';
    const agent = await this.agents
      .verifyToken(header.startsWith('Bearer ') ? header.slice(7) : undefined)
      .catch(() => null);
    if (!agent) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws) => {
      this.onConnection(agent, ws, req);
    });
  }

  private onConnection(agent: AgentIdentity, ws: WebSocket, req: IncomingMessage): void {
    // Um agente = uma conexão. Uma nova substitui a antiga (ex.: reinício do agente).
    this.conns.get(agent.id)?.ws.close(4000, 'replaced');
    const conn: Conn = {
      agent,
      ws,
      alive: true,
      status: new Map(),
      lastSeenWrite: 0,
      people: new Map(),
    };
    this.conns.set(agent.id, conn);
    this.touch(conn, {});
    this.logger.log(
      { agentId: agent.id, unitId: agent.unitId, ip: req.socket.remoteAddress },
      'Agente da portaria conectado',
    );

    ws.on('pong', () => (conn.alive = true));
    ws.on('message', (raw: Buffer) => {
      conn.alive = true;
      let message: AgentMessage;
      try {
        message = JSON.parse(raw.toString()) as AgentMessage;
      } catch {
        return;
      }
      void this.onMessage(conn, message).catch((error: unknown) => {
        this.logger.error({ err: error, agentId: agent.id }, 'Erro tratando mensagem do agente');
      });
    });
    ws.on('close', () => {
      if (this.conns.get(agent.id) === conn) {
        this.conns.delete(agent.id);
        this.logger.log({ agentId: agent.id }, 'Agente da portaria desconectado');
      }
    });
    ws.on('error', () => undefined);

    void this.pushState(conn);
  }

  private async onMessage(conn: Conn, message: AgentMessage): Promise<void> {
    switch (message.type) {
      case 'hello':
        this.touch(
          conn,
          { version: message.version.slice(0, 40), hostname: message.hostname.slice(0, 120) },
          true,
        );
        return;
      case 'status':
        conn.status = new Map(message.accessPoints.map((status) => [status.id, status]));
        this.touch(conn, {});
        return;
      case 'result': {
        const pending = this.pending.get(message.id);
        if (!pending) return;
        clearTimeout(pending.timer);
        this.pending.delete(message.id);
        pending.resolve(message);
        return;
      }
      case 'event': {
        await this.asAgent(conn.agent, () =>
          this.events.ingest(conn.agent, message.id, message.event),
        );
        // Confirma mesmo quando descarta (leitor de outro agente): senão o agente reenvia sempre.
        this.send(conn, { type: 'ack', id: message.id });
        this.touch(conn, {});
        return;
      }
    }
  }

  private pushAll(): void {
    for (const conn of this.conns.values()) void this.pushState(conn);
  }

  private async pushState(conn: Conn): Promise<void> {
    try {
      const state = await this.asAgent(conn.agent, () => this.state.forAgent(conn.agent));
      conn.people = new Map(state.people.map((person) => [person.id, person]));
      this.send(conn, { type: 'state', serverTime: new Date().toISOString(), ...state });
    } catch (error) {
      this.logger.error(
        { err: error, agentId: conn.agent.id },
        'Falha ao montar o estado do agente',
      );
    }
  }

  /** O agente age em nome da empresa dele; a auditoria registra quem criou o agente. */
  private asAgent<T>(agent: AgentIdentity, fn: () => Promise<T>): Promise<T> {
    return RequestContext.run({ companyId: agent.companyId, userId: agent.createdBy }, fn);
  }

  private send(conn: Conn, message: CloudMessage): void {
    if (conn.ws.readyState === WebSocket.OPEN) conn.ws.send(JSON.stringify(message));
  }

  /** Atualiza "visto por último" no máximo a cada 30 s (e sempre no hello). */
  private touch(conn: Conn, data: { version?: string; hostname?: string }, force = false): void {
    const now = Date.now();
    if (!force && now - conn.lastSeenWrite < 30_000) return;
    conn.lastSeenWrite = now;
    void this.agents.touch(conn.agent.id, data).catch(() => undefined);
  }
}
