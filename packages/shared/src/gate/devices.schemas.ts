import { z } from 'zod';
import { optionalText } from '../br/fields.js';

const isoInstant = z.iso.datetime({ offset: true });
const namedRef = z.object({ id: z.uuid(), name: z.string() });

// ─── Agentes (mini PC no condomínio) ────────────────────────────────────────────────

/**
 * Agente local da portaria (ADR 0026): roda num mini PC na rede do condomínio, conecta para
 * fora na nuvem e grava nos leitores quem pode entrar. Funciona sem internet com o que já
 * gravou.
 */
export const gateAgentSchema = z.object({
  id: z.uuid(),
  unitId: z.uuid(),
  name: z.string(),
  online: z.boolean(),
  version: z.string().nullable(),
  hostname: z.string().nullable(),
  lastSeenAt: isoInstant.nullable(),
  accessPoints: z.number().int(),
  createdAt: isoInstant,
});
export type GateAgent = z.infer<typeof gateAgentSchema>;

export const gateAgentInputSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome').max(80),
});
export type GateAgentInput = z.input<typeof gateAgentInputSchema>;

/** O token só aparece uma vez, na criação ou na troca. Vai no arquivo .env do agente. */
export const gateAgentTokenSchema = z.object({
  agent: gateAgentSchema,
  token: z.string(),
});
export type GateAgentToken = z.infer<typeof gateAgentTokenSchema>;

// ─── Pontos de acesso (leitores faciais, controladoras) ────────────────────────────

export const ACCESS_DRIVERS = ['intelbras', 'simulator'] as const;
export const accessDriverSchema = z.enum(ACCESS_DRIVERS);
export type AccessDriver = z.infer<typeof accessDriverSchema>;

export const ACCESS_DRIVER_LABELS: Record<AccessDriver, string> = {
  intelbras: 'Intelbras (leitor facial)',
  simulator: 'Simulador (teste sem equipamento)',
};

export const accessPointInputSchema = z
  .object({
    agentId: z.uuid('Escolha o agente'),
    name: z.string().trim().min(2, 'Informe o nome').max(80),
    driver: accessDriverSchema,
    host: optionalText(120),
    port: z.coerce.number().int().min(1).max(65535).default(80),
    username: optionalText(60),
    /** Vazio na edição mantém a senha gravada. Nunca volta nas respostas. */
    password: z.string().max(120).optional(),
    door: z.coerce.number().int().min(1).max(8).default(1),
    enabled: z.boolean().default(true),
  })
  .refine((input) => input.driver !== 'intelbras' || !!input.host, {
    path: ['host'],
    message: 'Informe o IP do leitor na rede do condomínio',
  });
export type AccessPointInput = z.input<typeof accessPointInputSchema>;

/** Situação do leitor informada pelo agente. Sem agente conectado, tudo fica desconhecido. */
export const accessPointStatusSchema = z.object({
  agentOnline: z.boolean(),
  online: z.boolean(),
  /** Pessoas já gravadas no leitor. */
  synced: z.number().int(),
  /** Gravações que falharam e serão tentadas de novo. */
  pending: z.number().int(),
  error: z.string().nullable(),
  lastSyncAt: isoInstant.nullable(),
});
export type AccessPointStatus = z.infer<typeof accessPointStatusSchema>;

export const accessPointSchema = z.object({
  id: z.uuid(),
  unitId: z.uuid(),
  agent: namedRef,
  name: z.string(),
  driver: accessDriverSchema,
  host: z.string().nullable(),
  port: z.number().int(),
  username: z.string().nullable(),
  hasPassword: z.boolean(),
  door: z.number().int(),
  enabled: z.boolean(),
  status: accessPointStatusSchema,
});
export type AccessPoint = z.infer<typeof accessPointSchema>;

// ─── Eventos de acesso ──────────────────────────────────────────────────────────────

export const ACCESS_EVENT_RESULTS = ['granted', 'denied', 'info', 'error'] as const;
export const accessEventResultSchema = z.enum(ACCESS_EVENT_RESULTS);
export type AccessEventResult = z.infer<typeof accessEventResultSchema>;

export const ACCESS_EVENT_RESULT_LABELS: Record<AccessEventResult, string> = {
  granted: 'Liberado',
  denied: 'Negado',
  info: 'Aviso',
  error: 'Falha',
};

export const ACCESS_METHODS = [
  'face',
  'card',
  'password',
  'fingerprint',
  'remote',
  'button',
  'qr',
  'other',
] as const;
export const accessMethodSchema = z.enum(ACCESS_METHODS);
export type AccessMethod = z.infer<typeof accessMethodSchema>;

export const ACCESS_METHOD_LABELS: Record<AccessMethod, string> = {
  face: 'Facial',
  card: 'Tag ou cartão',
  password: 'Senha',
  fingerprint: 'Digital',
  remote: 'Abertura remota',
  button: 'Botão',
  qr: 'QR code',
  other: 'Outro',
};

/** Quem passou: pessoa do condomínio, visitante ou veículo (pela tag). */
export const ACCESS_SUBJECT_KINDS = ['resident', 'visitor', 'vehicle'] as const;
export const accessSubjectKindSchema = z.enum(ACCESS_SUBJECT_KINDS);
export type AccessSubjectKind = z.infer<typeof accessSubjectKindSchema>;

export const accessEventSchema = z.object({
  id: z.uuid(),
  unit: namedRef,
  accessPoint: namedRef.nullable(),
  subject: z
    .object({
      id: z.uuid(),
      kind: accessSubjectKindSchema,
      name: z.string(),
      /** Unidade residencial, placa ou quem convidou. */
      detail: z.string().nullable(),
    })
    .nullable(),
  result: accessEventResultSchema,
  method: accessMethodSchema,
  detail: z.string().nullable(),
  /** Quem abriu pela portaria remota. */
  openedBy: namedRef.nullable(),
  /** Link temporário da foto do momento, quando o leitor tirou. */
  snapshotUrl: z.string().nullable(),
  occurredAt: isoInstant,
});
export type AccessEvent = z.infer<typeof accessEventSchema>;

export const accessEventListQuerySchema = z.object({
  unitId: z.uuid(),
  accessPointId: z.uuid().optional(),
  result: accessEventResultSchema.optional(),
  /** Paginação: eventos anteriores a este instante. */
  before: isoInstant.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type AccessEventListQuery = z.input<typeof accessEventListQuerySchema>;
