import { describe, expect, it } from 'vitest';
import { formatPlate, tagNumberSchema, vehicleInputSchema } from './vehicles.schemas.js';

const UNIT = '01900000-0000-7000-8000-000000000a01';

describe('vehicleInputSchema', () => {
  it('normaliza a placa antiga e a Mercosul', () => {
    expect(vehicleInputSchema.parse({ unitId: UNIT, plate: 'abc-1234' }).plate).toBe('ABC1234');
    expect(vehicleInputSchema.parse({ unitId: UNIT, plate: ' bra2e19 ' }).plate).toBe('BRA2E19');
  });

  it('recusa placa fora do padrão', () => {
    expect(vehicleInputSchema.safeParse({ unitId: UNIT, plate: 'AB12345' }).success).toBe(false);
  });

  it('formata a placa para exibir', () => {
    expect(formatPlate('BRA2E19')).toBe('BRA-2E19');
  });
});

describe('tagNumberSchema', () => {
  it('aceita dígitos e hexadecimal, sem espaços', () => {
    expect(tagNumberSchema.parse('00 12 ab 34')).toBe('0012AB34');
    expect(tagNumberSchema.safeParse('12').success).toBe(false);
    expect(tagNumberSchema.safeParse('XYZ123').success).toBe(false);
  });
});
