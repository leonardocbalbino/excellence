import { z } from 'zod';

const isoInstant = z.iso.datetime({ offset: true });

/**
 * Câmeras do condomínio (ADR 0027), vindas do DVR pelo servidor de vídeo (MediaMTX).
 * - `push`: o DVR envia o vídeo por RTMP para a nuvem. Nenhuma porta é aberta no condomínio.
 * - `pull`: a nuvem busca o RTSP do DVR (o DVR precisa estar acessível pela internet).
 */
export const CAMERA_MODES = ['push', 'pull'] as const;
export const cameraModeSchema = z.enum(CAMERA_MODES);
export type CameraMode = z.infer<typeof cameraModeSchema>;

export const CAMERA_MODE_LABELS: Record<CameraMode, string> = {
  push: 'O DVR envia (RTMP)',
  pull: 'A nuvem busca no DVR (RTSP)',
};

export const RTSP_TRANSPORTS = ['tcp', 'udp', 'automatic'] as const;
export const rtspTransportSchema = z.enum(RTSP_TRANSPORTS);
export type RtspTransport = z.infer<typeof rtspTransportSchema>;

export const cameraInputSchema = z
  .object({
    name: z.string().trim().min(2, 'Informe o nome').max(80),
    mode: cameraModeSchema,
    /** Só no modo pull. Vazio na edição mantém o endereço gravado (tem a senha do DVR). */
    sourceUrl: z
      .string()
      .trim()
      .max(500)
      .regex(/^(rtsps?|rtmps?):\/\/.+/i, 'O endereço começa com rtsp:// ou rtmp://')
      .or(z.literal(''))
      .optional(),
    rtspTransport: rtspTransportSchema.default('tcp'),
    /** pull: só conecta no DVR quando alguém está assistindo (poupa a internet). */
    onDemand: z.boolean().default(true),
    enabled: z.boolean().default(true),
    position: z.coerce.number().int().min(0).max(999).default(0),
  })
  .strict();
export type CameraInput = z.input<typeof cameraInputSchema>;

export const cameraSchema = z.object({
  id: z.uuid(),
  unitId: z.uuid(),
  name: z.string(),
  mode: cameraModeSchema,
  /** Endereço do DVR com a senha mascarada. Só para quem cuida dos equipamentos. */
  sourceUrl: z.string().nullable(),
  rtspTransport: rtspTransportSchema,
  onDemand: z.boolean(),
  enabled: z.boolean(),
  position: z.number().int(),
  /** Como configurar o DVR no modo push. Só para quem cuida dos equipamentos. */
  publish: z
    .object({
      url: z.string(),
      server: z.string(),
      key: z.string(),
    })
    .nullable(),
});
export type Camera = z.infer<typeof cameraSchema>;

/** Endereços para assistir, com o token de mídia (curto e só desta câmera). */
export const cameraStreamSchema = z.object({
  token: z.string(),
  expiresAt: isoInstant,
  /** WebRTC (WHEP), atraso abaixo de 1 s. Envie o token em "Authorization: Bearer". */
  webrtc: z.string(),
  /** HLS, para quem não tem WebRTC (e o app). Aceita o token em ?token=. */
  hls: z.string(),
});
export type CameraStream = z.infer<typeof cameraStreamSchema>;

export const cameraStatusSchema = z.object({
  /** Servidor de vídeo respondeu. */
  available: z.boolean(),
  online: z.boolean(),
  readers: z.number().int(),
  since: isoInstant.nullable(),
});
export type CameraStatus = z.infer<typeof cameraStatusSchema>;
