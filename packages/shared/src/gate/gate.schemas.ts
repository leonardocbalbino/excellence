import { z } from 'zod';
import { calendarDateSchema, optionalText } from '../br/fields.js';

const isoInstant = z.iso.datetime({ offset: true });
const namedRef = z.object({ id: z.uuid(), name: z.string() });

// ─── Funções da portaria por condomínio (posto) ─────────────────────────────────────

/**
 * Funções da portaria que o administrador liga em cada posto (ADR 0025). Desligada, a
 * função some do menu e do app de quem trabalha ali, e a API recusa as rotas dela.
 */
export const GATE_FEATURES = [
  'cameras',
  'face',
  'vehicle_tags',
  'visitors',
  'resident_app',
] as const;
export const gateFeatureSchema = z.enum(GATE_FEATURES);
export type GateFeature = z.infer<typeof gateFeatureSchema>;

export const GATE_FEATURE_LABELS: Record<GateFeature, string> = {
  cameras: 'Câmeras ao vivo',
  face: 'Reconhecimento facial',
  vehicle_tags: 'Tags veiculares',
  visitors: 'Visitantes e convites',
  resident_app: 'App do morador',
};

export const GATE_FEATURE_DESCRIPTIONS: Record<GateFeature, string> = {
  cameras: 'Imagens do DVR no site e no app, para quem tem permissão.',
  face: 'Cadastro do rosto pelo link e liberação nos leitores, mesmo sem internet.',
  vehicle_tags: 'Veículos cadastrados pelo morador; a portaria ativa a tag.',
  visitors: 'Convite com validade; o visitante pode mandar a selfie antes de chegar.',
  resident_app: 'O morador convida visitantes e acompanha os acessos da unidade.',
};

export const unitGateFeaturesSchema = z.object({
  unitId: z.uuid(),
  enabled: z.array(gateFeatureSchema),
});
export type UnitGateFeatures = z.infer<typeof unitGateFeaturesSchema>;

export const unitGateFeaturesInputSchema = z.object({
  enabled: z
    .array(gateFeatureSchema)
    .refine((values) => new Set(values).size === values.length, 'Função repetida'),
});
export type UnitGateFeaturesInput = z.input<typeof unitGateFeaturesInputSchema>;

/** Condomínios com portaria (alguma função ligada) que o usuário enxerga. */
export const gateUnitSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  enabled: z.array(gateFeatureSchema),
  residences: z.number().int(),
  residents: z.number().int(),
});
export type GateUnit = z.infer<typeof gateUnitSchema>;

// ─── Unidades residenciais ───────────────────────────────────────────────────────────

/**
 * Unidade residencial dentro do condomínio (bloco + número). Chamada de "unidade" na tela
 * de moradores; no restante do sistema, "unidade" é o posto de trabalho.
 */
export const residenceInputSchema = z.object({
  block: optionalText(30),
  number: z.string().trim().min(1, 'Informe o número').max(20),
});
export type ResidenceInput = z.input<typeof residenceInputSchema>;

export const residenceSchema = z.object({
  id: z.uuid(),
  unitId: z.uuid(),
  block: z.string().nullable(),
  number: z.string(),
  /** "Bloco A · 101" ou só "101". */
  label: z.string(),
  residents: z.number().int(),
});
export type Residence = z.infer<typeof residenceSchema>;

/** "Bloco A · 101"; sem bloco, só o número. Um bloco "A" vira "Bloco A". */
export function residenceLabel(block: string | null, number: string): string {
  if (!block) return number;
  const named = /^\d+$|^[A-Za-z]$/.test(block) ? `Bloco ${block}` : block;
  return `${named} · ${number}`;
}

// ─── Moradores e pessoas do condomínio ───────────────────────────────────────────────

export const RESIDENT_KINDS = ['owner', 'tenant', 'dependent', 'provider', 'staff'] as const;
export const residentKindSchema = z.enum(RESIDENT_KINDS);
export type ResidentKind = z.infer<typeof residentKindSchema>;

export const RESIDENT_KIND_LABELS: Record<ResidentKind, string> = {
  owner: 'Morador titular',
  tenant: 'Inquilino',
  dependent: 'Dependente',
  provider: 'Prestador de serviço',
  staff: 'Funcionário do condomínio',
};

/** Situação do rosto da pessoa nos leitores. */
export const FACE_STATUSES = ['none', 'link_sent', 'active'] as const;
export const faceStatusSchema = z.enum(FACE_STATUSES);
export type FaceStatus = z.infer<typeof faceStatusSchema>;

export const FACE_STATUS_LABELS: Record<FaceStatus, string> = {
  none: 'Sem facial',
  link_sent: 'Link enviado',
  active: 'Facial ativa',
};

export const optionalEmail = z
  .union([z.literal(''), z.email('E-mail inválido').max(200)])
  .nullish()
  .transform((value) => (value ? value.trim().toLowerCase() : null));

export const residentInputSchema = z
  .object({
    unitId: z.uuid(),
    /** Unidade residencial; vazio para prestador ou funcionário do condomínio. */
    residenceId: z.uuid().nullish(),
    name: z.string().trim().min(2, 'Informe o nome').max(120),
    kind: residentKindSchema,
    document: optionalText(30),
    phone: optionalText(30),
    email: optionalEmail,
    birthDate: calendarDateSchema.nullish(),
    notes: optionalText(500),
    isActive: z.boolean().default(true),
  })
  .refine((input) => input.kind === 'provider' || input.kind === 'staff' || !!input.residenceId, {
    path: ['residenceId'],
    message: 'Escolha a unidade de quem mora no condomínio',
  });
export type ResidentInput = z.input<typeof residentInputSchema>;

export const residentSchema = z.object({
  id: z.uuid(),
  unit: namedRef,
  residence: z.object({ id: z.uuid(), label: z.string() }).nullable(),
  name: z.string(),
  kind: residentKindSchema,
  document: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  birthDate: calendarDateSchema.nullable(),
  notes: z.string().nullable(),
  isActive: z.boolean(),
  faceStatus: faceStatusSchema,
  /** Quando o rosto foi enviado pelo link. */
  faceUpdatedAt: isoInstant.nullable(),
  /** Login no sistema (morador ou síndico, ADR 0031). */
  account: z
    .object({
      userId: z.uuid(),
      email: z.string(),
      isActive: z.boolean(),
      roles: z.array(z.string()),
    })
    .nullable(),
  createdAt: isoInstant,
});
export type Resident = z.infer<typeof residentSchema>;

/** Persona do login de quem mora: morador (a própria unidade) ou síndico (o condomínio). */
export const RESIDENT_ACCOUNT_ROLES = ['resident', 'syndic'] as const;
export const residentAccountRoleSchema = z.enum(RESIDENT_ACCOUNT_ROLES);
export type ResidentAccountRole = z.infer<typeof residentAccountRoleSchema>;

export const RESIDENT_ACCOUNT_ROLE_LABELS: Record<ResidentAccountRole, string> = {
  resident: 'Morador',
  syndic: 'Síndico',
};

export const residentAccountInputSchema = z.object({ role: residentAccountRoleSchema });
export type ResidentAccountInput = z.input<typeof residentAccountInputSchema>;

export const residentAccountCreatedSchema = z.object({
  email: z.string(),
  temporaryPassword: z.string(),
});
export type ResidentAccountCreated = z.infer<typeof residentAccountCreatedSchema>;

export const residentListQuerySchema = z.object({
  unitId: z.uuid(),
  residenceId: z.uuid().optional(),
  includeInactive: z.stringbool().default(false),
});
export type ResidentListQuery = z.input<typeof residentListQuerySchema>;
