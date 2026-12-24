import type { CameraStream } from '@excellence/shared';

export type PlayerState = 'connecting' | 'webrtc' | 'hls' | 'offline' | 'paused';

/**
 * Conexão de uma câmera (ADR 0027), vinda do player do stream-camera: tenta WebRTC (WHEP,
 * menos de 1 s de atraso) e cai para HLS se falhar. Reconecta sozinha e pede um token novo a
 * cada conexão.
 */
export class CameraConnection {
  private stopped = true;
  private cleanup: (() => void) | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly loadStream: () => Promise<CameraStream>,
    private readonly onState: (state: PlayerState) => void,
  ) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    void this.connect('webrtc');
  }

  /** Para o vídeo e libera a conexão: câmera fora da tela não gasta internet. */
  stop(): void {
    this.stopped = true;
    if (this.retry) clearTimeout(this.retry);
    this.cleanup?.();
    this.cleanup = null;
    this.onState('paused');
  }

  /** Método (e não o campo) para o TypeScript não presumir o valor depois de um await. */
  private isStopped(): boolean {
    return this.stopped;
  }

  private async connect(kind: 'webrtc' | 'hls'): Promise<void> {
    if (this.isStopped()) return;
    this.cleanup?.();
    this.cleanup = null;
    this.onState('connecting');
    try {
      const stream = await this.loadStream();
      if (this.isStopped()) return;
      const cleanup = kind === 'webrtc' ? await this.webrtc(stream) : await this.hls(stream);
      if (this.isStopped()) {
        cleanup();
        return;
      }
      this.cleanup = cleanup;
      this.onState(kind);
    } catch {
      if (this.isStopped()) return;
      if (kind === 'webrtc') {
        void this.connect('hls');
        return;
      }
      this.onState('offline');
      this.retry = setTimeout(() => void this.connect('webrtc'), 8000);
    }
  }

  private fail(kind: 'webrtc' | 'hls'): void {
    if (this.isStopped()) return;
    if (this.retry) clearTimeout(this.retry);
    this.retry = setTimeout(() => void this.connect(kind), 2000);
  }

  private async webrtc(stream: CameraStream): Promise<() => void> {
    if (typeof RTCPeerConnection === 'undefined') throw new Error('Sem WebRTC');
    const pc = new RTCPeerConnection();
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });
    const media = new MediaStream();
    pc.ontrack = (event) => {
      media.addTrack(event.track);
      this.video.srcObject = media;
    };
    await pc.setLocalDescription(await pc.createOffer());
    await waitIceGathering(pc, 2000);
    const auth = { Authorization: `Bearer ${stream.token}` };
    const response = await fetch(stream.webrtc, {
      method: 'POST',
      headers: { 'Content-Type': 'application/sdp', ...auth },
      body: pc.localDescription?.sdp ?? '',
    });
    if (response.status !== 201) {
      pc.close();
      throw new Error(`WHEP ${String(response.status)}`);
    }
    const session = response.headers.get('Location');
    await pc.setRemoteDescription({ type: 'answer', sdp: await response.text() });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Tempo esgotado')), 8000);
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          clearTimeout(timer);
          resolve();
        } else if (pc.connectionState === 'failed') {
          clearTimeout(timer);
          reject(new Error('Falha no WebRTC'));
        }
      };
    }).catch((error: unknown) => {
      pc.close();
      throw error;
    });
    pc.onconnectionstatechange = () => {
      if (['failed', 'disconnected', 'closed'].includes(pc.connectionState)) this.fail('webrtc');
    };
    await this.video.play().catch(() => undefined);
    return () => {
      pc.onconnectionstatechange = null;
      pc.close();
      this.video.srcObject = null;
      if (session) {
        void fetch(new URL(session, stream.webrtc), { method: 'DELETE', headers: auth }).catch(
          () => undefined,
        );
      }
    };
  }

  private async hls(stream: CameraStream): Promise<() => void> {
    const video = this.video;
    const { default: Hls } = await import('hls.js');
    if (!Hls.isSupported()) {
      // HLS nativo (Safari no iPhone): não envia header, então o token vai na URL.
      if (!video.canPlayType('application/vnd.apple.mpegurl')) throw new Error('Sem HLS');
      video.src = `${stream.hls}?token=${encodeURIComponent(stream.token)}`;
      await video.play().catch(() => undefined);
      return () => video.removeAttribute('src');
    }
    const hls = new Hls({
      liveSyncDurationCount: 2,
      lowLatencyMode: true,
      xhrSetup: (xhr) => xhr.setRequestHeader('Authorization', `Bearer ${stream.token}`),
    });
    await new Promise<void>((resolve, reject) => {
      hls.on(Hls.Events.MANIFEST_PARSED, () => resolve());
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) reject(new Error(`HLS ${data.details}`));
      });
      hls.loadSource(stream.hls);
      hls.attachMedia(video);
    }).catch((error: unknown) => {
      hls.destroy();
      throw error;
    });
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (data.fatal) this.fail('hls');
    });
    await video.play().catch(() => undefined);
    return () => hls.destroy();
  }
}

function waitIceGathering(pc: RTCPeerConnection, ms: number): Promise<void> {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}
