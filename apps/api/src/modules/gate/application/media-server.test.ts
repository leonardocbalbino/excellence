import { describe, expect, it } from 'vitest';
import type { AppConfig } from '../../../config/app-config';
import { maskUrl } from './cameras.service';
import { MediaServer } from './media-server';

function config(values: Record<string, unknown>): AppConfig {
  return { get: (key: string) => values[key] } as unknown as AppConfig;
}

const media = new MediaServer(
  config({
    JWT_SECRET: 'x'.repeat(40),
    MEDIAMTX_API_URL: 'http://127.0.0.1:9997',
    MEDIA_PUBLIC_URL: 'https://gestaoexcellence.com.br/media/',
    RTMP_PUBLIC_URL: 'rtmp://gestaoexcellence.com.br:1935',
    MEDIA_TOKEN_TTL_SECONDS: 600,
  }),
);
const CAMERA = '01900000-0000-7000-8000-000000000c01';

describe('MediaServer', () => {
  it('o token de mídia volta com o usuário, a empresa e a câmera', async () => {
    const { token } = await media.signToken({ userId: 'u1', companyId: 'c1', cameraId: CAMERA });
    expect(await media.verifyToken(token)).toEqual({
      userId: 'u1',
      companyId: 'c1',
      cameraId: CAMERA,
    });
  });

  it('recusa token de outra chave ou adulterado', async () => {
    const other = new MediaServer(
      config({ JWT_SECRET: 'y'.repeat(40), MEDIA_TOKEN_TTL_SECONDS: 600 }),
    );
    const { token } = await other.signToken({ userId: 'u1', companyId: 'c1', cameraId: CAMERA });
    expect(await media.verifyToken(token)).toBeNull();
    expect(await media.verifyToken(`${token}x`)).toBeNull();
    expect(await media.verifyToken(undefined)).toBeNull();
  });

  it('monta os endereços públicos e o de envio do DVR', () => {
    expect(media.streamUrls(CAMERA)).toEqual({
      webrtc: `https://gestaoexcellence.com.br/media/webrtc/${CAMERA}/whep`,
      hls: `https://gestaoexcellence.com.br/media/hls/${CAMERA}/index.m3u8`,
    });
    expect(media.publishInfo({ id: CAMERA, streamKey: 'chave' })).toEqual({
      url: `rtmp://gestaoexcellence.com.br:1935/${CAMERA}?key=chave`,
      server: `rtmp://gestaoexcellence.com.br:1935/${CAMERA}`,
      key: 'chave',
    });
  });

  it('busca o RTSP no DVR só sob demanda; push espera o DVR enviar', () => {
    expect(
      media.pathConf({
        id: CAMERA,
        mode: 'pull',
        sourceUrl: 'rtsp://dvr/1',
        rtspTransport: 'tcp',
        onDemand: true,
      }),
    ).toEqual({ source: 'rtsp://dvr/1', sourceOnDemand: true, rtspTransport: 'tcp' });
    expect(
      media.pathConf({
        id: CAMERA,
        mode: 'push',
        sourceUrl: null,
        rtspTransport: 'tcp',
        onDemand: true,
      }),
    ).toEqual({ source: 'publisher' });
  });
});

describe('maskUrl', () => {
  it('esconde a senha do DVR', () => {
    expect(maskUrl('rtsp://admin:segredo@10.0.0.5:554/cam/realmonitor?channel=1')).toBe(
      'rtsp://admin:***@10.0.0.5:554/cam/realmonitor?channel=1',
    );
    expect(maskUrl(null)).toBeNull();
  });
});
