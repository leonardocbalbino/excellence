import { log } from '../config.ts';
import type { AccessPointConfig, AgentEvent } from '../protocol.ts';
import { DigestClient } from './digest.ts';
import type { AccessDriver, DeviceEvent, DeviceUser } from './types.ts';

/**
 * Controladores de acesso facial Intelbras (linha baseada em Dahua: SS 3530/3540/5530... Face).
 * Usa a API HTTP CGI do equipamento:
 *   - AccessUser.cgi / AccessFace.cgi   cadastro de pessoas e faces
 *   - AccessCard.cgi                    tags veiculares e cartões da pessoa
 *   - accessControl.cgi?action=openDoor abertura remota
 *   - eventManager.cgi?action=attach    stream de eventos de acesso (tempo real)
 *   - snapshot.cgi                      foto do momento
 *
 * Firmwares antigos usam outra API (recordUpdater.cgi / FaceInfoManager.cgi).
 * Se o seu modelo não responder a estas rotas, os logs mostram o erro exato.
 */

// Códigos de "Method" do evento AccessControl.
const METHODS: Record<number, AgentEvent['method']> = {
  0: 'password',
  1: 'card',
  4: 'remote',
  5: 'button',
  6: 'fingerprint',
  15: 'face',
};

const DEFAULT_FROM = '2000-01-01 00:00:00';
const DEFAULT_TO = '2037-12-31 23:59:59';

export class IntelbrasDriver implements AccessDriver {
  private readonly http: DigestClient;
  private readonly cfg: AccessPointConfig;
  private abort?: AbortController;
  private stopped = false;

  constructor(cfg: AccessPointConfig) {
    this.cfg = cfg;
    this.http = new DigestClient(
      `http://${cfg.host}:${cfg.port}`,
      cfg.username ?? 'admin',
      cfg.password ?? '',
    );
  }

  async ping() {
    const info = await this.http.text('GET', '/cgi-bin/magicBox.cgi?action=getSystemInfo', {
      timeoutMs: 5000,
    });
    return { serial: info.match(/serialNumber=(\S+)/)?.[1] };
  }

  async openDoor() {
    await this.http.text(
      'GET',
      `/cgi-bin/accessControl.cgi?action=openDoor&channel=${this.cfg.door}&Type=Remote`,
    );
  }

  async upsertUser(u: DeviceUser) {
    const body = JSON.stringify({
      UserList: [
        {
          UserID: u.code,
          UserName: u.name.slice(0, 31),
          UserType: 0, // usuário comum
          Authority: 2, // 1 = administrador do equipamento, 2 = comum
          Doors: [this.cfg.door - 1],
          TimeSections: [255], // 255 = sempre
          ValidFrom: u.validFrom ? deviceTime(u.validFrom) : DEFAULT_FROM,
          ValidTo: u.validUntil ? deviceTime(u.validUntil) : DEFAULT_TO,
        },
      ],
    });
    // insertMulti falha se já existe -> tenta updateMulti.
    try {
      await this.http.text('POST', '/cgi-bin/AccessUser.cgi?action=insertMulti', {
        body,
        contentType: 'application/json',
      });
    } catch {
      await this.http.text('POST', '/cgi-bin/AccessUser.cgi?action=updateMulti', {
        body,
        contentType: 'application/json',
      });
    }
  }

  async removeUser(code: string) {
    await this.http.text(
      'GET',
      `/cgi-bin/AccessUser.cgi?action=removeMulti&UserIDList[0]=${encodeURIComponent(code)}`,
    );
  }

  async setFace(code: string, jpeg: Buffer) {
    const body = JSON.stringify({
      FaceList: [{ UserID: code, PhotoData: [jpeg.toString('base64')] }],
    });
    try {
      await this.http.text('POST', '/cgi-bin/AccessFace.cgi?action=insertMulti', {
        body,
        contentType: 'application/json',
        timeoutMs: 20_000,
      });
    } catch {
      // Já tinha face: atualiza. Se falhar de novo, o erro (ex.: "foto sem rosto detectável") sobe para o log.
      await this.http.text('POST', '/cgi-bin/AccessFace.cgi?action=updateMulti', {
        body,
        contentType: 'application/json',
        timeoutMs: 20_000,
      });
    }
  }

  async removeFace(code: string) {
    await this.http.text(
      'GET',
      `/cgi-bin/AccessFace.cgi?action=removeMulti&UserIDList[0]=${encodeURIComponent(code)}`,
    );
  }

  async setCards(code: string, cards: readonly string[], previous: readonly string[]) {
    for (const card of previous.filter((c) => !cards.includes(c))) {
      await this.http
        .text(
          'GET',
          `/cgi-bin/AccessCard.cgi?action=removeMulti&CardNoList[0]=${encodeURIComponent(card)}`,
        )
        .catch(() => {}); // já não existia
    }
    const added = cards.filter((c) => !previous.includes(c));
    if (!added.length) return;
    const body = JSON.stringify({
      // CardStatus 0 = normal; CardType 0 = cartão comum (a tag UHF chega como cartão).
      CardList: added.map((card) => ({ UserID: code, CardNo: card, CardStatus: 0, CardType: 0 })),
    });
    try {
      await this.http.text('POST', '/cgi-bin/AccessCard.cgi?action=insertMulti', {
        body,
        contentType: 'application/json',
      });
    } catch {
      await this.http.text('POST', '/cgi-bin/AccessCard.cgi?action=updateMulti', {
        body,
        contentType: 'application/json',
      });
    }
  }

  async snapshot(): Promise<Buffer | null> {
    try {
      const res = await this.http.request('GET', '/cgi-bin/snapshot.cgi?channel=1', {
        timeoutMs: 4000,
      });
      if (!res.ok || !res.headers.get('content-type')?.includes('image')) {
        await res.body?.cancel();
        return null;
      }
      return Buffer.from(await res.arrayBuffer());
    } catch {
      return null;
    }
  }

  start(onEvent: (e: DeviceEvent) => void) {
    this.stopped = false;
    void this.listen(onEvent);
  }

  stop() {
    this.stopped = true;
    this.abort?.abort();
  }

  /** Mantém o stream de eventos aberto; reconecta em caso de falha. */
  private async listen(onEvent: (e: DeviceEvent) => void) {
    let delay = 2000;
    while (!this.stopped) {
      this.abort = new AbortController();
      let watchdog: NodeJS.Timeout | undefined;
      const kick = () => {
        clearTimeout(watchdog);
        // Com heartbeat=5 o equipamento manda algo a cada 5s; 30s em silêncio = conexão morta.
        watchdog = setTimeout(() => this.abort?.abort(), 30_000);
      };
      try {
        const res = await this.http.request(
          'GET',
          '/cgi-bin/eventManager.cgi?action=attach&codes=[AccessControl]&heartbeat=5',
          {
            signal: this.abort.signal,
          },
        );
        if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
        log(this.cfg.name, 'escutando eventos do leitor');
        delay = 2000;
        kick();
        const decoder = new TextDecoder();
        let buf = '';
        for await (const chunk of res.body) {
          kick();
          buf += decoder.decode(chunk as Uint8Array, { stream: true });
          // Cada evento vem num bloco "Code=...;action=...;index=...;data={...}" separado por boundary.
          const parts = buf.split(/--myboundary/i);
          buf = parts.pop() ?? '';
          for (const part of parts) {
            const e = parseEvent(part);
            if (e) onEvent(e);
          }
        }
        throw new Error('stream encerrado pelo equipamento');
      } catch (err) {
        if (this.stopped) break;
        log(this.cfg.name, `eventos: ${(err as Error).message}; reconectando em ${delay / 1000}s`);
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 2, 60_000);
      } finally {
        clearTimeout(watchdog);
      }
    }
  }
}

/** Converte um bloco do stream do equipamento em evento normalizado. */
export function parseEvent(part: string): DeviceEvent | null {
  const m = part.match(/Code=(\w+);action=(\w+);index=(\d+)(?:;data=([\s\S]*))?/);
  if (!m || m[1] !== 'AccessControl') return null;
  let data: Record<string, unknown> = {};
  try {
    data = JSON.parse((m[4] ?? '{}').trim());
  } catch {
    return null;
  }
  const userId = String(data.UserID ?? '').trim();
  const status = Number(data.Status);
  const method = METHODS[Number(data.Method)] ?? 'other';
  const utc = Number(data.UTC);
  // Alguns firmwares mandam UTC com fuso aplicado; se o relógio parecer errado, usa a hora do agente.
  const at =
    utc && Math.abs(utc * 1000 - Date.now()) < 6 * 3600_000 ? new Date(utc * 1000) : new Date();
  const denied = status !== 1;
  return {
    kind: 'access',
    result: denied ? 'denied' : 'granted',
    method,
    personCode: userId || null,
    detail: denied
      ? `Negado pelo leitor (erro ${data.ErrorCode ?? '?'})${data.CardName ? ` · ${data.CardName}` : ''}`
      : null,
    occurredAt: at.toISOString(),
  };
}

/** ISO -> "YYYY-MM-DD HH:mm:ss" no fuso local (o leitor usa hora local). */
function deviceTime(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}
