import { z } from 'zod';
import { cnpjSchema, optionalText } from '../br/fields.js';

const isoInstant = z.iso.datetime({ offset: true });

/**
 * Administração da plataforma (ADR 0030): o super admin vê todas as empresas clientes, cria
 * empresas novas e entra numa empresa para dar suporte.
 */
export const platformCompanySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  legalName: z.string().nullable(),
  cnpj: z.string().nullable(),
  users: z.number().int(),
  employees: z.number().int(),
  units: z.number().int(),
  createdAt: isoInstant,
});
export type PlatformCompany = z.infer<typeof platformCompanySchema>;

export const platformCompanyInputSchema = z.object({
  name: z.string().trim().min(2, 'Informe o nome da empresa').max(120),
  legalName: optionalText(200),
  cnpj: cnpjSchema.nullish(),
  /** Primeiro administrador da empresa: recebe uma senha temporária. */
  adminName: z.string().trim().min(2, 'Informe o nome do administrador').max(120),
  adminEmail: z
    .email('E-mail inválido')
    .max(200)
    .transform((value) => value.trim().toLowerCase()),
});
export type PlatformCompanyInput = z.input<typeof platformCompanyInputSchema>;

export const platformCompanyCreatedSchema = z.object({
  company: platformCompanySchema,
  admin: z.object({ email: z.string(), temporaryPassword: z.string() }),
});
export type PlatformCompanyCreated = z.infer<typeof platformCompanyCreatedSchema>;

export const switchCompanyInputSchema = z.object({ companyId: z.uuid() });
export type SwitchCompanyInput = z.input<typeof switchCompanyInputSchema>;
