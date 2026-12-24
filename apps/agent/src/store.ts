import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config, log } from './config.ts';
import type { AgentEvent } from './protocol.ts';

/**
 * Estado local do agente (sobrevive a reinícios e quedas de internet):
 * - synced: o que já foi gravado em cada leitor (para aplicar só diferenças);
 * - outbox: eventos ainda não confirmados pela nuvem (reenviados ao reconectar).
 *
 * Fotos de rosto NÃO ficam no disco: são baixadas, gravadas no leitor e descartadas.
 */

export interface SyncedPerson {
  code: string;
  /** Impressão digital dos dados gravados (nome, validade...). */
  fp: string;
  /** Hash da foto gravada (null = sem foto). */
  face: string | null;
  /** Tags ou cartões gravados (ausente = nenhum). */
  cards?: string[];
}

interface State {
  synced: Record<string, Record<string, SyncedPerson>>;
  /** Número de série visto em cada leitor (detecta troca de equipamento). */
  serials?: Record<string, string>;
}

export interface OutboxItem {
  id: string;
  event: AgentEvent;
}

const MAX_OUTBOX = 5000;
const MAX_OUTBOX_SNAPSHOTS = 300; // limita o disco se a internet ficar fora por muito tempo

mkdirSync(config.dataDir, { recursive: true });
const stateFile = join(config.dataDir, 'state.json');
const outboxFile = join(config.dataDir, 'outbox.json');

function load<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as T;
  } catch {
    return fallback;
  }
}

function save(file: string, data: unknown) {
  const tmp = `${file}.tmp`;
  writeFileSync(tmp, JSON.stringify(data));
  renameSync(tmp, file);
}

const state = load<State>(stateFile, { synced: {} });
let outbox = load<OutboxItem[]>(outboxFile, []);

export const store = {
  synced(apId: string): Record<string, SyncedPerson> {
    return (state.synced[apId] ??= {});
  },
  forget(apId: string) {
    delete state.synced[apId];
    this.saveState();
  },
  /** Registra o serial; devolve true se mudou (equipamento trocado). */
  checkSerial(apId: string, serial: string | undefined): boolean {
    if (!serial) return false;
    state.serials ??= {};
    const prev = state.serials[apId];
    state.serials[apId] = serial;
    if (prev !== serial) this.saveState();
    return Boolean(prev && prev !== serial);
  },
  knownAccessPoints() {
    return Object.keys(state.synced);
  },
  saveState() {
    save(stateFile, state);
  },

  outbox(): readonly OutboxItem[] {
    return outbox;
  },
  enqueue(item: OutboxItem) {
    outbox.push(item);
    if (outbox.length > MAX_OUTBOX) {
      log(
        'outbox',
        `fila cheia, descartando ${outbox.length - MAX_OUTBOX} evento(s) mais antigo(s)`,
      );
      outbox = outbox.slice(-MAX_OUTBOX);
    }
    // Mantém fotos só nos eventos mais recentes.
    const withPhoto = outbox.filter((o) => o.event.snapshot);
    for (const o of withPhoto.slice(0, Math.max(0, withPhoto.length - MAX_OUTBOX_SNAPSHOTS)))
      o.event.snapshot = null;
    save(outboxFile, outbox);
  },
  ack(id: string) {
    const before = outbox.length;
    outbox = outbox.filter((o) => o.id !== id);
    if (outbox.length !== before) save(outboxFile, outbox);
  },
};
