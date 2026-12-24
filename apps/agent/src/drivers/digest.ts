import { createHash, randomBytes } from 'node:crypto';

/**
 * Cliente HTTP com autenticação Digest (padrão dos equipamentos Intelbras/Dahua).
 * Também aceita Basic, se o equipamento pedir.
 */
export class DigestClient {
  private challenge?: Record<string, string>;
  private basic = false;
  private nc = 0;
  private readonly base: string;
  private readonly user: string;
  private readonly pass: string;

  constructor(base: string, user: string, pass: string) {
    this.base = base;
    this.user = user;
    this.pass = pass;
  }

  async request(
    method: string,
    path: string,
    opts: { body?: string; contentType?: string; timeoutMs?: number; signal?: AbortSignal } = {},
  ): Promise<Response> {
    const doFetch = () => {
      const headers: Record<string, string> = {};
      if (opts.contentType) headers['Content-Type'] = opts.contentType;
      const auth = this.authHeader(method, path);
      if (auth) headers.Authorization = auth;
      return fetch(this.base + path, {
        method,
        headers,
        body: opts.body,
        signal: opts.signal ?? AbortSignal.timeout(opts.timeoutMs ?? 8000),
      });
    };

    let res = await doFetch();
    if (res.status === 401) {
      const www = res.headers.get('www-authenticate') ?? '';
      await res.body?.cancel();
      if (/^basic/i.test(www)) this.basic = true;
      else if (/^digest/i.test(www)) {
        this.challenge = parseChallenge(www);
        this.nc = 0;
      } else throw new Error('Equipamento pediu autenticação desconhecida');
      res = await doFetch();
      if (res.status === 401) {
        await res.body?.cancel();
        throw new Error('Usuário/senha do equipamento inválidos');
      }
    }
    return res;
  }

  /** Requisição simples que retorna o texto; erro se o equipamento responder "Error". */
  async text(method: string, path: string, opts: Parameters<DigestClient['request']>[2] = {}) {
    const res = await this.request(method, path, opts);
    const text = await res.text();
    if (!res.ok || /^\s*Error/i.test(text))
      throw new Error(`${path.split('?')[0]} -> ${res.status} ${text.trim().slice(0, 120)}`);
    return text;
  }

  private authHeader(method: string, uri: string): string | undefined {
    if (this.basic) return `Basic ${Buffer.from(`${this.user}:${this.pass}`).toString('base64')}`;
    const c = this.challenge;
    if (!c) return undefined;
    const md5 = (s: string) => createHash('md5').update(s).digest('hex');
    const ha1 = md5(`${this.user}:${c.realm}:${this.pass}`);
    const ha2 = md5(`${method}:${uri}`);
    const qop = c.qop
      ?.split(',')
      .map((s) => s.trim())
      .includes('auth')
      ? 'auth'
      : undefined;
    const nc = (++this.nc).toString(16).padStart(8, '0');
    const cnonce = randomBytes(8).toString('hex');
    const response = qop
      ? md5(`${ha1}:${c.nonce}:${nc}:${cnonce}:${qop}:${ha2}`)
      : md5(`${ha1}:${c.nonce}:${ha2}`);
    let h = `Digest username="${this.user}", realm="${c.realm}", nonce="${c.nonce}", uri="${uri}", algorithm=MD5, response="${response}"`;
    if (qop) h += `, qop=${qop}, nc=${nc}, cnonce="${cnonce}"`;
    if (c.opaque) h += `, opaque="${c.opaque}"`;
    return h;
  }
}

function parseChallenge(header: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of header.replace(/^Digest\s+/i, '').matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]*))/g)) {
    out[m[1]!.toLowerCase()] = m[2] ?? m[3] ?? '';
  }
  return out;
}
