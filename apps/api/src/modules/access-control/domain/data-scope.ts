import type { RoleScope } from '@excellence/shared';

/**
 * Escopo efetivo de uma permissão para um usuário: a união dos escopos de todos os perfis
 * dele que concedem a permissão. Os repositórios traduzem isto em filtros de consulta.
 */
export interface DataScope {
  /** Toda a empresa: dispensa os demais filtros. */
  readonly companyWide: boolean;
  readonly unitIds: readonly string[];
  readonly departmentIds: readonly string[];
  /** Equipe gerida pelo usuário. */
  readonly ownTeam: boolean;
  /** Os próprios registros do usuário. */
  readonly self: boolean;
  /**
   * Unidades residenciais de quem mora (escopo `own_residence`, ADR 0031) e os condomínios
   * delas. Só as telas da portaria que separam por unidade olham para isto.
   */
  readonly residenceIds: readonly string[];
  readonly residenceUnitIds: readonly string[];
}

export const EMPTY_SCOPE: DataScope = {
  companyWide: false,
  unitIds: [],
  departmentIds: [],
  ownTeam: false,
  self: false,
  residenceIds: [],
  residenceUnitIds: [],
};

/**
 * `ownUnitId`: posto do cadastro de funcionário (ou condomínio do cadastro de morador), que
 * o escopo `own_unit` vira. `ownResidence`: unidade residencial do cadastro de morador, que o
 * escopo `own_residence` vira. Sem cadastro, esses escopos não dão acesso a nada.
 */
export function mergeScopes(
  scopes: Iterable<RoleScope>,
  ownUnitId: string | null = null,
  ownResidence: { id: string; unitId: string } | null = null,
): DataScope {
  let companyWide = false;
  let ownTeam = false;
  let self = false;
  const unitIds = new Set<string>();
  const departmentIds = new Set<string>();
  const residenceIds = new Set<string>();
  const residenceUnitIds = new Set<string>();
  for (const scope of scopes) {
    switch (scope.type) {
      case 'company':
        companyWide = true;
        break;
      case 'unit':
        unitIds.add(scope.unitId);
        break;
      case 'department':
        departmentIds.add(scope.departmentId);
        break;
      case 'own_team':
        ownTeam = true;
        break;
      case 'self':
        self = true;
        break;
      case 'own_unit':
        if (ownUnitId) unitIds.add(ownUnitId);
        break;
      case 'own_residence':
        if (ownResidence) {
          residenceIds.add(ownResidence.id);
          residenceUnitIds.add(ownResidence.unitId);
        }
        break;
    }
  }
  if (companyWide) return { ...EMPTY_SCOPE, companyWide: true };
  return {
    companyWide,
    unitIds: [...unitIds],
    departmentIds: [...departmentIds],
    ownTeam,
    self,
    residenceIds: [...residenceIds],
    residenceUnitIds: [...residenceUnitIds],
  };
}

export function isEmptyScope(scope: DataScope): boolean {
  return (
    !scope.companyWide &&
    scope.unitIds.length === 0 &&
    scope.departmentIds.length === 0 &&
    !scope.ownTeam &&
    !scope.self &&
    scope.residenceIds.length === 0
  );
}

/**
 * Só a unidade residencial (morador): nada da empresa, de postos, departamentos, equipe ou
 * dos próprios registros de funcionário. O site mostra "Minha unidade" no lugar da gestão.
 */
export function isResidenceOnly(scope: DataScope): boolean {
  return (
    !scope.companyWide &&
    scope.unitIds.length === 0 &&
    scope.departmentIds.length === 0 &&
    !scope.ownTeam &&
    !scope.self &&
    scope.residenceIds.length > 0
  );
}

/** Conversão do registro do banco (colunas anuláveis) para o tipo discriminado. */
export function toRoleScope(row: {
  type: RoleScope['type'];
  unitId: string | null;
  departmentId: string | null;
}): RoleScope {
  switch (row.type) {
    case 'unit':
      return { type: 'unit', unitId: row.unitId ?? '' };
    case 'department':
      return { type: 'department', departmentId: row.departmentId ?? '' };
    default:
      return { type: row.type };
  }
}

export function fromRoleScope(scope: RoleScope): {
  type: RoleScope['type'];
  unitId: string | null;
  departmentId: string | null;
} {
  return {
    type: scope.type,
    unitId: scope.type === 'unit' ? scope.unitId : null,
    departmentId: scope.type === 'department' ? scope.departmentId : null,
  };
}
