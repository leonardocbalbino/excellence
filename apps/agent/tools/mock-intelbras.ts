/**
 * Leitor facial Intelbras FALSO (imita a API HTTP CGI, com Digest).
 * Serve para testar o driver "intelbras" do agente sem ter o equipamento.
 *
 *   node tools/mock-intelbras.ts           (porta 8099, usuário admin / senha admin123)
 *
 * No site (Portaria › Equipamentos), cadastre um leitor Intelbras com IP 127.0.0.1 (ou o IP
 * deste PC), porta 8099, usuário admin, senha admin123.
 *
 * Importante: imita a API documentada; o equipamento real pode ter diferenças
 * de firmware. O teste definitivo é sempre com o leitor físico.
 */
import { createHash, randomBytes } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';

const PORT = Number(process.env.MOCK_PORT ?? 8099);
const USER = 'admin';
const PASS = process.env.MOCK_PASSWORD ?? 'admin123';
const REALM = 'Login to MOCK-SS3530';
const EVENT_MS = Number(process.env.MOCK_EVENT_MS ?? 15_000);
/** Mude para simular a troca do equipamento (o agente deve regravar todos). */
const SERIAL = process.env.MOCK_SERIAL ?? 'MOCK0001';

const users = new Map<string, { name: string; face: boolean; validTo: string }>();
const cards = new Map<string, string>(); // número da tag -> UserID
const nonces = new Set<string>();
const md5 = (s: string) => createHash('md5').update(s).digest('hex');
const log = (...a: unknown[]) => console.log(new Date().toISOString(), '[mock-leitor]', ...a);

function authorized(req: IncomingMessage): boolean {
  const h = req.headers.authorization ?? '';
  if (!h.startsWith('Digest ')) return false;
  const p: Record<string, string> = {};
  for (const m of h.slice(7).matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]*))/g))
    p[m[1]!] = m[2] ?? m[3] ?? '';
  if (p.username !== USER || !nonces.has(p.nonce!)) return false;
  const ha1 = md5(`${USER}:${REALM}:${PASS}`);
  const ha2 = md5(`${req.method}:${p.uri}`);
  return p.response === md5(`${ha1}:${p.nonce}:${p.nc}:${p.cnonce}:${p.qop}:${ha2}`);
}

function challenge(res: ServerResponse) {
  const nonce = randomBytes(16).toString('hex');
  nonces.add(nonce);
  res.writeHead(401, {
    'WWW-Authenticate': `Digest realm="${REALM}", qop="auth", nonce="${nonce}", opaque="${md5(REALM)}"`,
  });
  res.end();
}

const ok = (res: ServerResponse) => res.end('OK\r\n');
const bad = (res: ServerResponse) => {
  res.writeHead(400);
  res.end('Error\r\nBad Request!\r\n');
};
const readBody = (req: IncomingMessage) =>
  new Promise<string>((r) => {
    let s = '';
    req.on('data', (c) => (s += c));
    req.on('end', () => r(s));
  });

// JPEG mínimo válido (1x1) para o snapshot.
const JPEG = Buffer.from(
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==',
  'base64',
);

const streams = new Set<ServerResponse>();

function emit(data: Record<string, unknown>) {
  const body = `Code=AccessControl;action=Pulse;index=0;data=${JSON.stringify(data, null, 3)}\r\n`;
  const part = `--myboundary\r\nContent-Type: text/plain\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}\r\n`;
  for (const s of streams) s.write(part);
}

createServer(async (req, res) => {
  if (!authorized(req)) return challenge(res);
  const url = new URL(req.url ?? '/', 'http://x');
  const action = url.searchParams.get('action');
  const path = url.pathname;

  if (path === '/cgi-bin/magicBox.cgi' && action === 'getSystemInfo') {
    return void res.end(`deviceType=SS 3530 MF FACE (MOCK)\r\nserialNumber=${SERIAL}\r\n`);
  }
  if (path === '/cgi-bin/accessControl.cgi' && action === 'openDoor') {
    log(`🔓 porta ${url.searchParams.get('channel')} aberta remotamente`);
    setTimeout(
      () => emit({ Method: 4, Status: 1, UserID: '', Door: 0, UTC: Math.floor(Date.now() / 1000) }),
      300,
    );
    return ok(res);
  }
  if (path === '/cgi-bin/AccessUser.cgi') {
    if (action === 'insertMulti' || action === 'updateMulti') {
      const list = (JSON.parse(await readBody(req)).UserList ?? []) as {
        UserID: string;
        UserName: string;
        ValidTo: string;
      }[];
      for (const u of list) {
        const exists = users.has(u.UserID);
        if (action === 'insertMulti' && exists) return bad(res);
        if (action === 'updateMulti' && !exists) return bad(res);
        users.set(u.UserID, {
          name: u.UserName,
          face: users.get(u.UserID)?.face ?? false,
          validTo: u.ValidTo,
        });
        log(
          `${action === 'insertMulti' ? 'pessoa criada' : 'pessoa atualizada'}: ${u.UserID} ${u.UserName} (até ${u.ValidTo})`,
        );
      }
      return ok(res);
    }
    if (action === 'removeMulti') {
      const id = url.searchParams.get('UserIDList[0]') ?? '';
      users.delete(id);
      log(`pessoa removida: ${id}`);
      return ok(res);
    }
  }
  if (path === '/cgi-bin/AccessFace.cgi') {
    if (action === 'insertMulti' || action === 'updateMulti') {
      const list = (JSON.parse(await readBody(req)).FaceList ?? []) as {
        UserID: string;
        PhotoData: string[];
      }[];
      for (const f of list) {
        const u = users.get(f.UserID);
        if (!u) return bad(res);
        if (action === 'insertMulti' && u.face) return bad(res);
        u.face = true;
        log(
          `face gravada: ${f.UserID} (${Math.round(((f.PhotoData[0]?.length ?? 0) * 0.75) / 1024)} KB)`,
        );
      }
      return ok(res);
    }
    if (action === 'removeMulti') {
      const u = users.get(url.searchParams.get('UserIDList[0]') ?? '');
      if (u) u.face = false;
      return ok(res);
    }
  }
  if (path === '/cgi-bin/AccessCard.cgi') {
    if (action === 'insertMulti' || action === 'updateMulti') {
      const list = (JSON.parse(await readBody(req)).CardList ?? []) as {
        UserID: string;
        CardNo: string;
      }[];
      for (const c of list) {
        if (!users.has(c.UserID)) return bad(res);
        if (action === 'insertMulti' && cards.has(c.CardNo)) return bad(res);
        cards.set(c.CardNo, c.UserID);
        log(`tag gravada: ${c.CardNo} para ${c.UserID}`);
      }
      return ok(res);
    }
    if (action === 'removeMulti') {
      const card = url.searchParams.get('CardNoList[0]') ?? '';
      if (!cards.delete(card)) return bad(res);
      log(`tag removida: ${card}`);
      return ok(res);
    }
  }
  if (path === '/cgi-bin/snapshot.cgi') {
    res.writeHead(200, { 'Content-Type': 'image/jpeg' });
    return void res.end(JPEG);
  }
  if (path === '/cgi-bin/eventManager.cgi' && action === 'attach') {
    res.writeHead(200, { 'Content-Type': 'multipart/x-mixed-replace; boundary=myboundary' });
    streams.add(res);
    log('cliente escutando eventos');
    const hb = setInterval(
      () =>
        res.write(
          '--myboundary\r\nContent-Type: text/plain\r\nContent-Length: 9\r\n\r\nHeartbeat\r\n',
        ),
      5000,
    );
    req.on('close', () => {
      clearInterval(hb);
      streams.delete(res);
    });
    return;
  }
  bad(res);
}).listen(PORT, () =>
  log(`leitor falso em http://127.0.0.1:${PORT} (usuário ${USER} / senha ${PASS})`),
);

// Simula pessoas passando no leitor.
setInterval(() => {
  const withFace = [...users.entries()].filter(([, u]) => u.face);
  const utc = Math.floor(Date.now() / 1000);
  const tags = [...cards.entries()];
  if (tags.length && Math.random() < 0.3) {
    const [card, id] = tags[Math.floor(Math.random() * tags.length)]!;
    log(`tag lida na garagem: ${card} (${id})`);
    emit({
      Method: 1,
      Status: 1,
      UserID: id,
      CardNo: card,
      Door: 0,
      ErrorCode: 0,
      UTC: utc,
      Type: 'Entry',
    });
    return;
  }
  if (withFace.length && Math.random() < 0.75) {
    const [id, u] = withFace[Math.floor(Math.random() * withFace.length)]!;
    log(`rosto reconhecido: ${id} ${u.name}`);
    emit({
      Method: 15,
      Status: 1,
      UserID: id,
      CardName: u.name,
      Door: 0,
      ErrorCode: 0,
      UTC: utc,
      Type: 'Entry',
    });
  } else {
    log('rosto desconhecido');
    emit({ Method: 15, Status: 0, UserID: '', Door: 0, ErrorCode: 16, UTC: utc, Type: 'Entry' });
  }
}, EVENT_MS);
