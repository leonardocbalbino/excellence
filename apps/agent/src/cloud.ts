import { hostname, platform } from 'node:os';
import WebSocket from 'ws';
import { config, log, VERSION } from './config.ts';
import {
  PROTOCOL_VERSION,
  type AccessPointStatus,
  type AgentEvent,
  type AgentMessage,
  type CloudMessage,
} from './protocol.ts';
import { store } from './store.ts';

type StateMsg = Extract<CloudMessage, { type: 'state' }>;
type CmdMsg = Extract<CloudMessage, { type: 'cmd' }>;

/**
 * Conexão de saída com a nuvem (WebSocket). Reconecta sozinha com backoff.
 * Eventos vão para uma fila em disco e só saem dela quando a nuvem confirma (ack):
 * nada se perde se a internet do condomínio cair.
 */
export class CloudClient {
  private ws?: WebSocket;
  private retry = 1000;
  private alive = false;
  private heartbeat?: NodeJS.Timeout;
  private onState: (s: StateMsg) => void = () => {};
  private onCommand: (
    c: CmdMsg,
  ) => Promise<{ ok: boolean; error?: string; data?: { snapshot?: string | null } }> =
    async () => ({
      ok: false,
    });

  handlers(h: { onState: CloudClient['onState']; onCommand: CloudClient['onCommand'] }) {
    this.onState = h.onState;
    this.onCommand = h.onCommand;
  }

  get connected() {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect() {
    const ws = new WebSocket(config.wsUrl, {
      headers: { Authorization: `Bearer ${config.token}` },
      handshakeTimeout: 10_000,
    });
    this.ws = ws;

    ws.on('open', () => {
      log('nuvem', `conectado a ${config.cloudUrl}`);
      this.retry = 1000;
      this.alive = true;
      this.send({
        type: 'hello',
        version: VERSION,
        protocol: PROTOCOL_VERSION,
        hostname: hostname(),
        platform: platform(),
      });
      for (const item of store.outbox())
        this.send({ type: 'event', id: item.id, event: item.event });
      if (store.outbox().length)
        log('nuvem', `reenviando ${store.outbox().length} evento(s) da fila offline`);
      // Detecta conexão "morta" (ex.: roteador caiu sem fechar o socket).
      this.heartbeat = setInterval(() => {
        if (!this.alive) return ws.terminate();
        this.alive = false;
        ws.ping();
      }, 30_000);
    });
    ws.on('pong', () => (this.alive = true));
    ws.on('ping', () => (this.alive = true));

    ws.on('message', (raw) => {
      this.alive = true;
      let msg: CloudMessage;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (msg.type === 'state') this.onState(msg);
      else if (msg.type === 'ack') store.ack(msg.id);
      else if (msg.type === 'cmd') {
        void this.onCommand(msg)
          .catch((err: Error) => ({ ok: false, error: err.message }))
          .then((r) => this.send({ type: 'result', id: msg.id, ...r }));
      }
    });

    ws.on('unexpected-response', (_req, res) => {
      if (res.statusCode === 401)
        log('nuvem', 'TOKEN INVÁLIDO: gere um novo token no site (Portaria › Equipamentos)');
      else log('nuvem', `resposta inesperada: HTTP ${res.statusCode}`);
    });
    ws.on('error', (err: Error & { code?: string }) =>
      log('nuvem', `sem conexão: ${err.message || err.code || 'nuvem inacessível'}`),
    );
    ws.on('close', (code) => {
      clearInterval(this.heartbeat);
      if (code === 4000)
        log('nuvem', 'conexão substituída por outra instância do agente com o mesmo token');
      const wait = this.retry + Math.random() * 1000;
      log('nuvem', `desconectado; tentando de novo em ${Math.round(wait / 1000)}s`);
      setTimeout(() => this.connect(), wait);
      this.retry = Math.min(this.retry * 2, 30_000);
    });
  }

  /** Enfileira o evento (disco) e envia se estiver online. */
  sendEvent(id: string, event: AgentEvent) {
    store.enqueue({ id, event });
    this.send({ type: 'event', id, event });
  }

  sendStatus(accessPoints: AccessPointStatus[]) {
    this.send({ type: 'status', accessPoints });
  }

  /** Baixa a foto de rosto de uma pessoa (não fica salva em disco). */
  async downloadFace(personId: string): Promise<Buffer> {
    const res = await fetch(`${config.apiUrl}/gate/agent/faces/${encodeURIComponent(personId)}`, {
      headers: { Authorization: `Bearer ${config.token}` },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`download da face falhou: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }

  private send(msg: AgentMessage) {
    if (this.connected) this.ws!.send(JSON.stringify(msg));
  }
}
