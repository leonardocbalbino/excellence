/**
 * Protocolo nuvem ⇄ agente local (WebSocket, JSON), vindo do stream-camera (ADR 0026).
 * MANTENHA IGUAL a apps/api/src/modules/gate/domain/agent-protocol.ts.
 *
 * O agente abre `wss://<site>/api/v1/gate/agent/ws` com `Authorization: Bearer agt_<id>.<segredo>`.
 * Sempre o agente inicia a conexão: nenhuma porta fica aberta no condomínio.
 *
 * Modelo "estado desejado": a nuvem envia a lista completa de leitores e de quem pode
 * entrar; o agente compara com o que já gravou em cada leitor e aplica só a diferença. Sem
 * internet, o leitor continua funcionando com o que tem.
 */

export const PROTOCOL_VERSION = 1;

// ─── nuvem → agente ───
export interface AccessPointConfig {
  id: string;
  name: string;
  driver: 'intelbras' | 'simulator';
  host: string | null;
  port: number;
  username: string | null;
  password: string | null;
  /** Número da porta/relé no controlador (1 = primeira). */
  door: number;
}

export interface PersonState {
  id: string;
  /** UserID gravado no leitor. */
  code: string;
  name: string;
  kind: 'resident' | 'staff' | 'visitor' | 'vehicle';
  validFrom: string | null;
  validUntil: string | null;
  /** Hash da foto; null = sem rosto. Foto baixada em GET /api/v1/gate/agent/faces/:id */
  faceHash: string | null;
  /** Números das tags ou cartões (tags veiculares). Ausente em agentes antigos = nenhum. */
  cards?: string[];
}

export type CloudMessage =
  | { type: 'state'; accessPoints: AccessPointConfig[]; people: PersonState[]; serverTime: string }
  | { type: 'cmd'; id: string; cmd: 'door.open'; args: { accessPointId: string } }
  | { type: 'cmd'; id: string; cmd: 'resync'; args: { accessPointId: string } }
  | { type: 'ack'; id: string };

// ─── agente → nuvem ───
export interface AgentEvent {
  accessPointId: string;
  kind: 'access' | 'device';
  result: 'granted' | 'denied' | 'info' | 'error';
  method: 'face' | 'card' | 'password' | 'fingerprint' | 'remote' | 'button' | 'qr' | 'other';
  /** UserID reconhecido pelo leitor (code da pessoa). */
  personCode?: string | null;
  detail?: string | null;
  occurredAt: string;
  /** JPEG em base64 (foto do momento, tirada pelo leitor). */
  snapshot?: string | null;
}

export interface AccessPointStatus {
  id: string;
  online: boolean;
  error?: string | null;
  /** Pessoas já gravadas no leitor. */
  synced: number;
  /** Gravações que falharam e serão tentadas de novo. */
  pending: number;
  lastSyncAt?: string | null;
  /** Pessoas que o leitor recusou (ex.: foto sem rosto detectável). */
  failures?: { personId: string; error: string }[];
}

export type AgentMessage =
  | { type: 'hello'; version: string; protocol: number; hostname: string; platform: string }
  | { type: 'status'; accessPoints: AccessPointStatus[] }
  | { type: 'event'; id: string; event: AgentEvent }
  | {
      type: 'result';
      id: string;
      ok: boolean;
      error?: string;
      data?: { snapshot?: string | null };
    };
