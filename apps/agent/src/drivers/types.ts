import type { AgentEvent } from '../protocol.ts';

/** Pessoa como gravada no leitor. */
export interface DeviceUser {
  code: string;
  name: string;
  validFrom: string | null;
  validUntil: string | null;
}

/** Evento vindo do leitor (o agente completa com accessPointId e foto). */
export type DeviceEvent = Omit<AgentEvent, 'accessPointId' | 'snapshot'>;

/**
 * Interface comum a qualquer equipamento de acesso.
 * Para suportar outra marca/modelo, basta implementar esta interface
 * e registrar em drivers/index.ts. Nada mais no agente muda.
 */
export interface AccessDriver {
  /** Começa a escutar eventos do leitor (reconecta sozinho). */
  start(onEvent: (e: DeviceEvent) => void): void;
  stop(): void;
  /**
   * Lança erro se o leitor não responder. Devolve o número de série, se disponível:
   * se mudar, o equipamento foi trocado e o agente regrava todas as pessoas.
   */
  ping(): Promise<{ serial?: string } | void>;
  openDoor(): Promise<void>;
  upsertUser(u: DeviceUser): Promise<void>;
  removeUser(code: string): Promise<void>;
  setFace(code: string, jpeg: Buffer): Promise<void>;
  removeFace(code: string): Promise<void>;
  /**
   * Troca as tags ou cartões da pessoa: grava os de `cards` e apaga os de `previous` que
   * saíram. Lista vazia remove todos.
   */
  setCards(code: string, cards: readonly string[], previous: readonly string[]): Promise<void>;
  /** Foto do momento (JPEG) ou null se o equipamento não suportar. */
  snapshot(): Promise<Buffer | null>;
}
