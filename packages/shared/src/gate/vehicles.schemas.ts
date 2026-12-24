import { z } from 'zod';
import { optionalText } from '../br/fields.js';

const isoInstant = z.iso.datetime({ offset: true });
const namedRef = z.object({ id: z.uuid(), name: z.string() });

/** Fase 6 da portaria (ADR 0029): veículos do condomínio e as tags veiculares. */

/** Placa sem hífen e em maiúsculas: modelo antigo (ABC1234) ou Mercosul (ABC1D23). */
export const PLATE_PATTERN = /^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$/;

export function normalizePlate(value: string): string {
  return value.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

/** "ABC1D23" → "ABC-1D23" (só para exibir). */
export function formatPlate(plate: string): string {
  return plate.length === 7 ? `${plate.slice(0, 3)}-${plate.slice(3)}` : plate;
}

export const plateSchema = z
  .string()
  .transform(normalizePlate)
  .refine((plate) => PLATE_PATTERN.test(plate), 'Placa inválida (ex.: ABC1D23 ou ABC-1234)');

/** Número da tag ou cartão, como o leitor informa (dígitos ou hexadecimal). */
export const tagNumberSchema = z
  .string()
  .transform((value) => value.replace(/\s/g, '').toUpperCase())
  .refine(
    (tag) => /^[0-9A-F]{4,32}$/.test(tag),
    'Número da tag inválido (4 a 32 dígitos ou letras A–F)',
  );

export const vehicleInputSchema = z.object({
  unitId: z.uuid(),
  /** Unidade do dono; vazio para veículo do condomínio ou de prestador. */
  residenceId: z.uuid().nullish(),
  /** Pessoa do condomínio dona do veículo (opcional). */
  residentId: z.uuid().nullish(),
  plate: plateSchema,
  brand: optionalText(40),
  model: optionalText(60),
  color: optionalText(30),
  notes: optionalText(500),
  isActive: z.boolean().default(true),
});
export type VehicleInput = z.input<typeof vehicleInputSchema>;

export const vehicleTagInputSchema = z.object({ tag: tagNumberSchema });
export type VehicleTagInput = z.input<typeof vehicleTagInputSchema>;

export const vehicleSchema = z.object({
  id: z.uuid(),
  unit: namedRef,
  residence: z.object({ id: z.uuid(), label: z.string() }).nullable(),
  resident: namedRef.nullable(),
  plate: z.string(),
  brand: z.string().nullable(),
  model: z.string().nullable(),
  color: z.string().nullable(),
  notes: z.string().nullable(),
  isActive: z.boolean(),
  tag: z.string().nullable(),
  tagActivatedAt: isoInstant.nullable(),
  createdAt: isoInstant,
});
export type Vehicle = z.infer<typeof vehicleSchema>;

export const vehicleListQuerySchema = z.object({
  unitId: z.uuid(),
  residenceId: z.uuid().optional(),
  includeInactive: z.stringbool().default(false),
});
export type VehicleListQuery = z.input<typeof vehicleListQuerySchema>;
