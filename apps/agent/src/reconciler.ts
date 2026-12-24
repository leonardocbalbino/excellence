import { createHash, randomUUID } from 'node:crypto';
import type { CloudClient } from './cloud.ts';
import { log } from './config.ts';
import { createDriver } from './drivers/index.ts';
import type { AccessDriver, DeviceEvent } from './drivers/types.ts';
import type { AccessPointConfig, AccessPointStatus, PersonState } from './protocol.ts';
import { store } from './store.ts';

interface AP {
  cfg: AccessPointConfig;
  cfgKey: string;
  driver: AccessDriver;
  online: boolean;
  error: string | null;
  pending: number;
  lastSyncAt: string | null;
  lastRemoteOpen: number;
  /** Pessoas que o leitor recusou na última sincronização. */
  failures: { personId: string; error: string }[];
}

/**
 * Coração do agente: compara o estado desejado (vindo da nuvem) com o que
 * já está gravado em cada leitor e aplica só a diferença.
 * Roda quando chega estado novo, e periodicamente (para pegar leitores que voltaram).
 */
export class Reconciler {
  private readonly aps = new Map<string, AP>();
  private people: PersonState[] = [];
  private running = false;
  private rerun = false;
  private readonly cloud: CloudClient;

  constructor(cloud: CloudClient) {
    this.cloud = cloud;
  }

  /** Novo estado da nuvem: atualiza leitores (cria/recria drivers) e pessoas. */
  applyState(accessPoints: AccessPointConfig[], people: PersonState[]) {
    this.people = people;
    const wanted = new Map(accessPoints.map((a) => [a.id, a]));

    for (const [id, ap] of this.aps) {
      const next = wanted.get(id);
      if (!next || JSON.stringify(next) !== ap.cfgKey) {
        ap.driver.stop();
        this.aps.delete(id);
        if (!next) {
          log(ap.cfg.name, 'removido da configuração');
          store.forget(id);
        }
      }
    }
    for (const cfg of accessPoints) {
      if (this.aps.has(cfg.id)) continue;
      const driver = createDriver(cfg);
      const ap: AP = {
        cfg,
        cfgKey: JSON.stringify(cfg),
        driver,
        online: false,
        error: null,
        pending: 0,
        lastSyncAt: null,
        lastRemoteOpen: 0,
        failures: [],
      };
      this.aps.set(cfg.id, ap);
      driver.start((e) => void this.onDeviceEvent(ap, e));
      log(
        cfg.name,
        `configurado (${cfg.driver}${cfg.host ? ` ${cfg.host}:${cfg.port}` : ''}, porta ${cfg.door})`,
      );
    }
    // Esquece estado de leitores que não existem mais.
    for (const id of store.knownAccessPoints()) if (!wanted.has(id)) store.forget(id);

    void this.run();
  }

  async run(): Promise<void> {
    if (this.running) {
      this.rerun = true;
      return;
    }
    this.running = true;
    try {
      do {
        this.rerun = false;
        for (const ap of this.aps.values()) await this.reconcile(ap);
        this.reportStatus();
      } while (this.rerun);
    } finally {
      this.running = false;
    }
  }

  async openDoor(apId: string): Promise<{ snapshot: string | null }> {
    const ap = this.aps.get(apId);
    if (!ap) throw new Error('Ponto de acesso não configurado neste agente');
    await ap.driver.openDoor();
    ap.lastRemoteOpen = Date.now();
    log(ap.cfg.name, 'abertura remota executada');
    await new Promise((r) => setTimeout(r, 600)); // dá tempo da porta abrir antes da foto
    const snap = await ap.driver.snapshot();
    return { snapshot: snap ? snap.toString('base64') : null };
  }

  async resync(apId: string) {
    if (!this.aps.has(apId)) throw new Error('Ponto de acesso não configurado neste agente');
    store.forget(apId);
    log(this.aps.get(apId)!.cfg.name, 'ressincronização completa solicitada');
    await this.run();
  }

  status(): AccessPointStatus[] {
    return [...this.aps.values()].map((ap) => ({
      id: ap.cfg.id,
      online: ap.online,
      error: ap.error,
      synced: Object.keys(store.synced(ap.cfg.id)).length,
      pending: ap.pending,
      lastSyncAt: ap.lastSyncAt,
      failures: ap.failures.slice(0, 50),
    }));
  }

  reportStatus() {
    this.cloud.sendStatus(this.status());
  }

  // ---------------------------------------------------------------- interno
  private async reconcile(ap: AP) {
    try {
      const info = await ap.driver.ping();
      if (!ap.online)
        log(ap.cfg.name, `leitor online${info?.serial ? ` (série ${info.serial})` : ''}`);
      ap.online = true;
      if (store.checkSerial(ap.cfg.id, info?.serial ?? undefined)) {
        log(
          ap.cfg.name,
          'equipamento TROCADO (número de série mudou): regravando todas as pessoas',
        );
        store.forget(ap.cfg.id);
      }
    } catch (err) {
      if (ap.online || ap.error !== (err as Error).message)
        log(ap.cfg.name, `leitor OFFLINE: ${(err as Error).message}`);
      ap.online = false;
      ap.error = (err as Error).message;
      return;
    }

    const synced = store.synced(ap.cfg.id);
    const desired = new Map(this.people.map((p) => [p.id, p]));
    let failures = 0;
    let lastError: string | null = null;
    let changes = 0;
    const personFailures: { personId: string; error: string }[] = [];
    const fail = (what: string, err: unknown, personId?: string) => {
      failures++;
      lastError = `${what}: ${(err as Error).message}`;
      if (personId) personFailures.push({ personId, error: (err as Error).message.slice(0, 200) });
      log(ap.cfg.name, `falha ${lastError}`);
    };

    // 1) Remove quem não deve mais ter acesso (morador saiu, visitante expirou...).
    for (const [personId, s] of Object.entries(synced)) {
      if (desired.get(personId)?.code === s.code) continue;
      try {
        if (s.face) await ap.driver.removeFace(s.code).catch(() => {});
        if (s.cards?.length) await ap.driver.setCards(s.code, [], s.cards).catch(() => {});
        await ap.driver.removeUser(s.code);
        delete synced[personId];
        changes++;
      } catch (err) {
        fail(`remover ${s.code}`, err);
      }
    }

    // 2) Grava/atualiza quem deve ter acesso.
    for (const p of desired.values()) {
      const fp = fingerprint(p);
      let s = synced[p.id];
      try {
        if (!s || s.fp !== fp) {
          await ap.driver.upsertUser({
            code: p.code,
            name: p.name,
            validFrom: p.validFrom,
            validUntil: p.validUntil,
          });
          s = synced[p.id] = { code: p.code, fp, face: s?.face ?? null, cards: s?.cards ?? [] };
          changes++;
        }
        if (p.faceHash !== s.face) {
          if (p.faceHash) await ap.driver.setFace(p.code, await this.cloud.downloadFace(p.id));
          else await ap.driver.removeFace(p.code);
          s.face = p.faceHash;
          changes++;
        }
        const cards = [...(p.cards ?? [])].sort();
        const current = s.cards ?? [];
        if (cards.join(',') !== current.join(',')) {
          await ap.driver.setCards(p.code, cards, current);
          s.cards = cards;
          changes++;
        }
      } catch (err) {
        fail(`gravar ${p.code} ${p.name}`, err, p.id);
      }
      if (changes && changes % 20 === 0) store.saveState();
    }

    store.saveState();
    ap.pending = failures;
    ap.failures = personFailures;
    ap.error = lastError;
    ap.lastSyncAt = new Date().toISOString();
    if (changes)
      log(
        ap.cfg.name,
        `sincronizado: ${changes} alteração(ões), ${Object.keys(synced).length} pessoa(s) no leitor${failures ? `, ${failures} falha(s)` : ''}`,
      );
  }

  private async onDeviceEvent(ap: AP, e: DeviceEvent) {
    // A abertura remota já é registrada pela nuvem; ignora o eco do leitor.
    if (e.method === 'remote' && Date.now() - ap.lastRemoteOpen < 15_000) return;
    const snap = await ap.driver.snapshot();
    log(
      ap.cfg.name,
      `evento: ${e.result} via ${e.method}${e.personCode ? ` (UserID ${e.personCode})` : ''}`,
    );
    this.cloud.sendEvent(randomUUID(), {
      ...e,
      accessPointId: ap.cfg.id,
      snapshot: snap ? snap.toString('base64') : null,
    });
  }
}

function fingerprint(p: PersonState) {
  return createHash('sha1')
    .update(`${p.code}|${p.name}|${p.validFrom ?? ''}|${p.validUntil ?? ''}`)
    .digest('hex')
    .slice(0, 12);
}
