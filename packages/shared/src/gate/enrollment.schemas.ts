import { z } from 'zod';

const isoInstant = z.iso.datetime({ offset: true });

/**
 * Cadastro facial por link (ADR 0026). O condomínio ou o porteiro gera o link; a pessoa
 * abre no celular, aceita o termo e envia a selfie. Não há aprovação humana: passando nas
 * checagens, o rosto vai para os leitores.
 */
export const FACE_LINK_TTL_HOURS = 48;

export const FACE_LINK_CHANNELS = ['share', 'email'] as const;
export const faceLinkChannelSchema = z.enum(FACE_LINK_CHANNELS);
export type FaceLinkChannel = z.infer<typeof faceLinkChannelSchema>;

export const faceLinkInputSchema = z
  .object({
    channel: faceLinkChannelSchema,
    /** Só no envio por e-mail; vazio usa o e-mail do cadastro. */
    email: z
      .union([z.literal(''), z.email('E-mail inválido').max(200)])
      .nullish()
      .transform((value) => (value ? value.trim().toLowerCase() : null)),
  })
  .strict();
export type FaceLinkInput = z.input<typeof faceLinkInputSchema>;

export const faceLinkSchema = z.object({
  /** Caminho no site: /f/<código>. O código só aparece aqui, uma vez. */
  path: z.string(),
  /** Endereço completo, quando a API conhece o endereço do site. */
  url: z.string().nullable(),
  expiresAt: isoInstant,
  emailSent: z.boolean(),
  emailError: z.string().nullable(),
});
export type FaceLink = z.infer<typeof faceLinkSchema>;

// ─── Página pública /f/:código ──────────────────────────────────────────────────────

/** Versão do termo aceito; muda quando o texto mudar (fica gravada no aceite). */
export const FACE_CONSENT_VERSION = '2026-12-24';

export const FACE_CONSENT_TEXT: readonly string[] = [
  'Autorizo o uso da foto do meu rosto (dado biométrico) só para liberar a minha entrada neste condomínio pelos leitores faciais da portaria.',
  'A foto é gravada nos leitores do condomínio e guardada de forma protegida pela administradora da portaria. Ela não é usada para outra finalidade nem compartilhada com terceiros.',
  'Posso pedir a qualquer momento ao condomínio para ver, corrigir ou apagar a minha foto. Quando eu deixar de ter acesso ao condomínio, a foto é apagada dos leitores.',
];

export const publicEnrollmentSchema = z.object({
  purpose: z.literal('face'),
  companyName: z.string(),
  unitName: z.string(),
  residenceLabel: z.string().nullable(),
  /** Só o primeiro nome, para a pessoa confirmar que o link é dela. */
  firstName: z.string(),
  expiresAt: isoInstant,
  /** Período da visita, quando o link é de um visitante. */
  visit: z.object({ validFrom: isoInstant, validUntil: isoInstant }).nullable(),
  consentVersion: z.string(),
  consentText: z.array(z.string()),
});
export type PublicEnrollment = z.infer<typeof publicEnrollmentSchema>;

/** Limites da selfie enviada (a página reduz a foto no próprio celular antes de enviar). */
export const FACE_PHOTO_MAX_BYTES = 400 * 1024;
export const FACE_PHOTO_MIN_SIDE = 240;
export const FACE_PHOTO_MAX_SIDE = 1600;

export const publicFaceUploadSchema = z.object({
  contentType: z.literal('image/jpeg'),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(FACE_PHOTO_MAX_BYTES, 'A foto ficou grande demais. Tente de novo.'),
});
export type PublicFaceUpload = z.input<typeof publicFaceUploadSchema>;

export const publicFaceSubmitSchema = z.object({
  fileId: z.uuid(),
  consent: z.literal(true, 'É preciso aceitar o termo'),
});
export type PublicFaceSubmit = z.input<typeof publicFaceSubmitSchema>;
