import { describe, expect, it } from 'vitest';
import { visitorInputSchema } from './visitors.schemas.js';

const base = {
  unitId: '01900000-0000-7000-8000-000000000a01',
  name: 'Carlos Lima',
  kind: 'guest',
  validFrom: '2026-12-24T10:00:00.000Z',
  validUntil: '2026-12-24T18:00:00.000Z',
} as const;

describe('visitorInputSchema', () => {
  it('aceita uma visita no mesmo dia e normaliza os campos opcionais', () => {
    const parsed = visitorInputSchema.parse({ ...base, email: 'Carlos@Exemplo.com' });
    expect(parsed.email).toBe('carlos@exemplo.com');
    expect(parsed.document).toBeNull();
  });

  it('recusa o fim antes do início', () => {
    const result = visitorInputSchema.safeParse({
      ...base,
      validUntil: '2026-12-24T09:00:00.000Z',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['validUntil']);
  });

  it('recusa visita de mais de 30 dias', () => {
    const result = visitorInputSchema.safeParse({
      ...base,
      validUntil: '2027-02-01T10:00:00.000Z',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toMatch(/30 dias/);
  });
});
