import type { Camera } from '@excellence/shared';
import { PauseIcon, PlayIcon, VideoOffIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/feedback';
import { useApi } from '@/lib/services';
import { CameraConnection, type PlayerState } from './camera-connection';

const STATE_LABELS: Record<PlayerState, string> = {
  connecting: 'Conectando…',
  webrtc: 'Ao vivo',
  hls: 'Ao vivo (HLS)',
  offline: 'Sem sinal',
  paused: 'Pausado',
};

/**
 * Câmera ao vivo. Só toca quando está na tela (poupa a internet do condomínio e da VPS) e
 * pode ser pausada.
 */
export function CameraPlayer({ camera }: { camera: Camera }) {
  const api = useApi();
  const video = useRef<HTMLVideoElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const connection = useRef<CameraConnection | null>(null);
  const [state, setState] = useState<PlayerState>('paused');
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (!video.current) return;
    const current = new CameraConnection(
      video.current,
      () => api.gate.cameraStream(camera.id),
      setState,
    );
    connection.current = current;
    return () => current.stop();
  }, [api, camera.id]);

  useEffect(() => {
    const element = box.current;
    const current = connection.current;
    if (!element || !current) return;
    if (paused) {
      current.stop();
      return;
    }
    if (typeof IntersectionObserver === 'undefined') {
      current.start();
      return () => current.stop();
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) current.start();
      else current.stop();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      current.stop();
    };
  }, [paused]);

  const live = state === 'webrtc' || state === 'hls';
  return (
    <div ref={box} className="overflow-hidden rounded-xl border bg-black">
      <div className="relative aspect-video">
        <video
          ref={video}
          muted
          playsInline
          autoPlay
          className="size-full object-contain"
          aria-label={`Câmera ${camera.name}`}
        />
        {!live ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-sm text-white/80">
            {state === 'connecting' ? <Spinner /> : <VideoOffIcon className="size-6" />}
            {STATE_LABELS[state]}
          </div>
        ) : null}
      </div>
      <div className="flex items-center gap-2 bg-sidebar px-3 py-2 text-sm text-sidebar-foreground">
        <span
          className={`size-2 rounded-full ${live ? 'bg-emerald-400' : 'bg-white/30'}`}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1 truncate font-medium">{camera.name}</span>
        <span className="text-xs text-white/60">{STATE_LABELS[state]}</span>
        <Button
          variant="ghost"
          size="sm"
          className="text-sidebar-foreground"
          onClick={() => setPaused((value) => !value)}
          aria-label={paused ? `Retomar ${camera.name}` : `Pausar ${camera.name}`}
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
        </Button>
      </div>
    </div>
  );
}
