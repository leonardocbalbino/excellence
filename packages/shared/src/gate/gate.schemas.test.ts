import { describe, expect, it } from 'vitest';
import { residenceLabel, residentInputSchema } from './gate.schemas.js';

const UNIT = '01900000-0000-7000-8000-000000000301';

describe('residenceLabel', () => {
  it('nomeia o bloco curto e deixa o resto como está', () => {
    expect(residenceLabel('A', '101')).toBe('Bloco A · 101');
    expect(residenceLabel('2', '34')).toBe('Bloco 2 · 34');
    expect(residenceLabel('Torre Sul', '1201')).toBe('Torre Sul · 1201');
    expect(residenceLabel(null, '7')).toBe('7');
  });
});

describe('residentInputSchema', () => {
  it('morador precisa de unidade; prestador e funcionário do condomínio, não', () => {
    const base = { unitId: UNIT, name: 'Maria Souza' };
    expect(residentInputSchema.safeParse({ ...base, kind: 'owner' }).success).toBe(false);
    expect(residentInputSchema.safeParse({ ...base, kind: 'provider' }).success).toBe(true);
    expect(residentInputSchema.safeParse({ ...base, kind: 'staff' }).success).toBe(true);
  });

  it('e-mail vazio vira null e o preenchido sai em minúsculas', () => {
    const base = { unitId: UNIT, name: 'João', kind: 'provider' as const };
    expect(residentInputSchema.parse({ ...base, email: '' }).email).toBeNull();
    expect(residentInputSchema.parse({ ...base, email: 'Joao@Email.com' }).email).toBe(
      'joao@email.com',
    );
  });
});
