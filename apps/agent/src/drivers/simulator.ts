import { config, log } from '../config.ts';
import type { AccessPointConfig } from '../protocol.ts';
import type { AccessDriver, DeviceEvent, DeviceUser } from './types.ts';

/**
 * Leitor facial simulado: guarda as pessoas em memória e gera eventos de
 * acesso aleatórios. Serve para testar o fluxo completo sem equipamento.
 */
export class SimulatorDriver implements AccessDriver {
  private readonly users = new Map<string, DeviceUser & { face: boolean; cards: string[] }>();
  private timer?: NodeJS.Timeout;
  private readonly cfg: AccessPointConfig;

  constructor(cfg: AccessPointConfig) {
    this.cfg = cfg;
  }

  async ping() {}

  async openDoor() {
    await sleep(200);
    log(this.cfg.name, `🔓 porta ${this.cfg.door} aberta (simulado)`);
  }

  async upsertUser(u: DeviceUser) {
    const cur = this.users.get(u.code);
    this.users.set(u.code, { ...u, face: cur?.face ?? false, cards: cur?.cards ?? [] });
    log(this.cfg.name, `pessoa gravada: ${u.code} ${u.name}`);
  }

  async removeUser(code: string) {
    this.users.delete(code);
    log(this.cfg.name, `pessoa removida: ${code}`);
  }

  async setFace(code: string, jpeg: Buffer) {
    const u = this.users.get(code);
    if (!u) throw new Error(`pessoa ${code} não existe no leitor`);
    u.face = true;
    log(this.cfg.name, `face gravada: ${code} (${Math.round(jpeg.length / 1024)} KB)`);
  }

  async removeFace(code: string) {
    const u = this.users.get(code);
    if (u) u.face = false;
  }

  async setCards(code: string, cards: readonly string[]) {
    const u = this.users.get(code);
    if (!u) throw new Error(`pessoa ${code} não existe no leitor`);
    u.cards = [...cards];
    log(this.cfg.name, `tags gravadas: ${code} (${cards.length})`);
  }

  async snapshot() {
    return null;
  }

  start(onEvent: (e: DeviceEvent) => void) {
    if (!config.simulatorRandomEvents) return;
    const tick = () => {
      this.timer = setTimeout(
        () => {
          onEvent(this.randomEvent());
          tick();
        },
        config.simulatorIntervalMs * (0.5 + Math.random()),
      );
    };
    tick();
  }

  stop() {
    clearTimeout(this.timer);
  }

  private randomEvent(): DeviceEvent {
    const known = [...this.users.values()].filter((u) => u.face || u.cards.length);
    const occurredAt = new Date().toISOString();
    if (known.length && Math.random() < 0.8) {
      const u = known[Math.floor(Math.random() * known.length)]!;
      const method = u.face ? 'face' : 'card';
      return { kind: 'access', result: 'granted', method, personCode: u.code, occurredAt };
    }
    return {
      kind: 'access',
      result: 'denied',
      method: 'face',
      personCode: null,
      detail: 'Rosto não reconhecido (simulado)',
      occurredAt,
    };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
