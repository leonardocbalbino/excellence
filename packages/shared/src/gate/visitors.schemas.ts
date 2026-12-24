import { z } from 'zod';
import { optionalText } from '../br/fields.js';
import { faceStatusSchema, optionalEmail } from './gate.schemas.js';

const isoInstant = z.iso.datetime({ offset: true });
const namedRef = z.object({ id: z.uuid(), name: z.string() });

/** Fase 5 da portaria (ADR 0028): visitantes com validade, convidados pelo condomínio. */
export const VISITOR_KINDS = ['guest', 'service', 'delivery'] as const;
export const visitorKindSchema = z.enum(VISITOR_KINDS);
export type VisitorKind = z.infer<typeof visitorKindSchema>;

export const VISITOR_KIND_LABELS: Record<VisitorKind, string> = {
  guest: 'Visita',
  service: 'Prestador de serviço',
  delivery: 'Entrega',
};

/** Uma visita vale no máximo 30 dias; acima disso, cadastre como prestador do condomínio. */
export const VISIT_MAX_DAYS = 30;

export const visitorInputSchema = z
  .object({
    unitId: z.uuid(),
    /** Unidade visitada; vazio quando a visita é para o condomínio (administração, obra). */
    residenceId: z.uuid().nullish(),
    name: z.string().trim().min(2, 'Informe o nome').max(120),
    kind: visitorKindSchema,
    document: optionalText(30),
    phone: optionalText(30),
    email: optionalEmail,
    validFrom: isoInstant,
    validUntil: isoInstant,
    notes: optionalText(500),
  })
  .refine((input) => Date.parse(input.validUntil) > Date.parse(input.validFrom), {
    path: ['validUntil'],
    message: 'O fim precisa ser depois do início',
  })
  .refine(
    (input) =>
      Date.parse(input.validUntil) - Date.parse(input.validFrom) <= VISIT_MAX_DAYS * 86_400_000,
    { path: ['validUntil'], message: `A visita pode durar até ${String(VISIT_MAX_DAYS)} dias` },
  );
export type VisitorInput = z.input<typeof visitorInputSchema>;

export const VISITOR_STATUSES = ['scheduled', 'active', 'ended', 'cancelled'] as const;
export const visitorStatusSchema = z.enum(VISITOR_STATUSES);
export type VisitorStatus = z.infer<typeof visitorStatusSchema>;

export const VISITOR_STATUS_LABELS: Record<VisitorStatus, string> = {
  scheduled: 'Agendada',
  active: 'Liberada agora',
  ended: 'Encerrada',
  cancelled: 'Cancelada',
};

export const visitorSchema = z.object({
  id: z.uuid(),
  unit: namedRef,
  residence: z.object({ id: z.uuid(), label: z.string() }).nullable(),
  name: z.string(),
  kind: visitorKindSchema,
  document: z.string().nullable(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  notes: z.string().nullable(),
  validFrom: isoInstant,
  validUntil: isoInstant,
  status: visitorStatusSchema,
  faceStatus: faceStatusSchema,
  faceUpdatedAt: isoInstant.nullable(),
  invitedBy: namedRef.nullable(),
  cancelledAt: isoInstant.nullable(),
  createdAt: isoInstant,
});
export type Visitor = z.infer<typeof visitorSchema>;

export const VISITOR_PERIODS = ['current', 'past'] as const;

export const visitorListQuerySchema = z.object({
  unitId: z.uuid(),
  /** current: agendadas e liberadas agora; past: encerradas e canceladas (as 200 últimas). */
  period: z.enum(VISITOR_PERIODS).default('current'),
});
export type VisitorListQuery = z.input<typeof visitorListQuerySchema>;
