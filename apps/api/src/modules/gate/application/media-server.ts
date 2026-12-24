import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { jwtVerify, SignJWT } from 'jose';
import { AppConfig } from '../../../config/app-config';

/** O que o servidor de vídeo precisa saber de uma câmera. */
export interface MediaCamera {
  id: string;
  mode: 'push' | 'pull';
  sourceUrl: string | null;
  rtspTransport: 'tcp' | 'udp' | 'automatic';
  onDemand: boolean;
}

export interface MediaTokenPayload {
  userId: string;
  companyId: string;
  cameraId: string;
}

export interface PathStatus {
  online: boolean;
  readers: number;
  since: string | null;
}

export class MediaServerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'MediaServerError';
  }
}

const AUDIENCE = 'excellence-media';

/**
 * Servidor de vídeo MediaMTX (ADR 0027), vindo do stream-camera. Cada câmera é um caminho
 * (`path`) com o id dela; os caminhos são criados pela API de controle (só na máquina) e o
 * MediaMTX pergunta à nossa API, a cada conexão, se pode publicar ou assistir.
 */
@Injectable()
export class MediaServer {
  private readonly apiUrl: string | null;
  private readonly publicUrl: string | null;
  private readonly rtmpUrl: string | null;
  private readonly ttlSeconds: number;
  private readonly key: Uint8Array;

  constructor(config: AppConfig) {
    this.apiUrl = config.get('MEDIAMTX_API_URL')?.replace(/\/+$/, '') ?? null;
    this.publicUrl = config.get('MEDIA_PUBLIC_URL')?.replace(/\/+$/, '') ?? null;
    this.rtmpUrl = config.get('RTMP_PUBLIC_URL')?.replace(/\/+$/, '') ?? null;
    this.ttlSeconds = config.get('MEDIA_TOKEN_TTL_SECONDS');
    // Chave própria dos tokens de mídia, derivada do segredo da sessão: um token de mídia
    // nunca vale como sessão, e vice-versa.
    this.key = createHmac('sha256', config.get('JWT_SECRET')).update('media-token').digest();
  }

  /** A API de controle está configurada (dá para criar os caminhos). */
  get controlConfigured(): boolean {
    return this.apiUrl !== null;
  }

  /** Dá para criar os caminhos e assistir (endereço público conhecido). */
  get configured(): boolean {
    return this.apiUrl !== null && this.publicUrl !== null;
  }

  // ─── Tokens de mídia ───

  async signToken(payload: MediaTokenPayload): Promise<{ token: string; expiresAt: Date }> {
    const expiresAt = new Date(Date.now() + this.ttlSeconds * 1000);
    const token = await new SignJWT({ cid: payload.companyId, cam: payload.cameraId })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(payload.userId)
      .setAudience(AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
      .sign(this.key);
    return { token, expiresAt };
  }

  async verifyToken(token: string | null | undefined): Promise<MediaTokenPayload | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.key, {
        audience: AUDIENCE,
        algorithms: ['HS256'],
      });
      if (
        typeof payload.sub !== 'string' ||
        typeof payload.cid !== 'string' ||
        typeof payload.cam !== 'string'
      ) {
        return null;
      }
      return { userId: payload.sub, companyId: payload.cid, cameraId: payload.cam };
    } catch {
      return null;
    }
  }

  // ─── Endereços ───

  streamUrls(cameraId: string): { webrtc: string; hls: string } {
    const base = this.publicUrl ?? '';
    const path = encodeURIComponent(cameraId);
    return { webrtc: `${base}/webrtc/${path}/whep`, hls: `${base}/hls/${path}/index.m3u8` };
  }

  /** Onde o DVR envia o vídeo no modo push. Sem RTMP_PUBLIC_URL, null. */
  publishInfo(camera: { id: string; streamKey: string }) {
    if (!this.rtmpUrl) return null;
    const server = `${this.rtmpUrl}/${camera.id}`;
    return { url: `${server}?key=${camera.streamKey}`, server, key: camera.streamKey };
  }

  // ─── API de controle ───

  pathConf(camera: MediaCamera): Record<string, unknown> {
    if (camera.mode === 'push') return { source: 'publisher' };
    return {
      source: camera.sourceUrl,
      sourceOnDemand: camera.onDemand,
      rtspTransport: camera.rtspTransport,
    };
  }

  async listPaths(): Promise<string[]> {
    const result = await this.call<{ items: { name: string }[] }>(
      'GET',
      '/v3/config/paths/list?itemsPerPage=10000',
    );
    return result.items.map((item) => item.name);
  }

  async upsertPath(camera: MediaCamera, exists: boolean): Promise<void> {
    const action = exists ? 'replace' : 'add';
    await this.call(
      'POST',
      `/v3/config/paths/${action}/${encodeURIComponent(camera.id)}`,
      this.pathConf(camera),
    );
  }

  async deletePath(id: string): Promise<void> {
    try {
      await this.call('DELETE', `/v3/config/paths/delete/${encodeURIComponent(id)}`);
    } catch (error) {
      if (!(error instanceof MediaServerError && error.status === 404)) throw error;
    }
  }

  async pathStatus(id: string): Promise<PathStatus> {
    try {
      const path = await this.call<{
        ready?: boolean;
        online?: boolean;
        readyTime?: string | null;
        onlineTime?: string | null;
        readers?: unknown[];
      }>('GET', `/v3/paths/get/${encodeURIComponent(id)}`);
      return {
        online: Boolean(path.online ?? path.ready),
        readers: path.readers?.length ?? 0,
        since: path.onlineTime ?? path.readyTime ?? null,
      };
    } catch (error) {
      if (error instanceof MediaServerError && error.status === 404) {
        return { online: false, readers: 0, since: null };
      }
      throw error;
    }
  }

  private async call<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
    if (!this.apiUrl) throw new MediaServerError(503, 'Servidor de vídeo não configurado.');
    const response = await fetch(`${this.apiUrl}${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : null,
      signal: AbortSignal.timeout(5000),
    });
    const text = await response.text();
    if (!response.ok) {
      throw new MediaServerError(
        response.status,
        `MediaMTX ${method} ${path}: ${text.slice(0, 200)}`,
      );
    }
    return (text ? JSON.parse(text) : undefined) as T;
  }
}
