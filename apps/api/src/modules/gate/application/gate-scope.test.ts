import { describe, expect, it } from 'vitest';
import { mergeScopes } from '../../access-control/domain/data-scope';
import { canSeeUnit, personWhere, residenceFilter, residenceOnly } from './gate-scope';

const UNIT = '01900000-0000-7000-8000-0000000000u1';
const OTHER_UNIT = '01900000-0000-7000-8000-0000000000u2';
const RESIDENCE = '01900000-0000-7000-8000-0000000000r1';

describe('escopo de quem mora (ADR 0031)', () => {
  const resident = mergeScopes([{ type: 'own_residence' }], null, { id: RESIDENCE, unitId: UNIT });
  const syndic = mergeScopes([{ type: 'own_unit' }], UNIT);

  it('o morador alcança só a própria unidade, não o condomínio inteiro', () => {
    expect(canSeeUnit(resident, UNIT)).toBe(false);
    expect(residenceOnly(resident, UNIT)).toBe(true);
    expect(residenceOnly(resident, OTHER_UNIT)).toBe(false);
    expect(residenceFilter(resident, UNIT)).toEqual({ residenceId: { in: [RESIDENCE] } });
    expect(personWhere(resident)).toEqual({
      OR: [{ unitId: { in: [] } }, { residenceId: { in: [RESIDENCE] } }],
    });
  });

  it('o síndico (condomínio do cadastro) vê o condomínio inteiro', () => {
    expect(canSeeUnit(syndic, UNIT)).toBe(true);
    expect(residenceOnly(syndic, UNIT)).toBe(false);
    expect(residenceFilter(syndic, UNIT)).toEqual({});
  });

  it('own_residence sem cadastro de morador não dá acesso a nada', () => {
    const empty = mergeScopes([{ type: 'own_residence' }]);
    expect(empty.residenceIds).toEqual([]);
    expect(residenceOnly(empty, UNIT)).toBe(false);
  });

  it('escopo de empresa dispensa os filtros', () => {
    const company = mergeScopes([{ type: 'company' }, { type: 'own_residence' }], null, {
      id: RESIDENCE,
      unitId: UNIT,
    });
    expect(company.residenceIds).toEqual([]);
    expect(personWhere(company)).toEqual({});
  });
});
