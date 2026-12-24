import { HttpStatus } from '@nestjs/common';
import { ProblemType } from '@excellence/shared';
import { ProblemException } from '../../../common/errors/problem.exception';
import type { DataScope } from '../../access-control/domain/data-scope';
import type { AccessGrant } from '../../access-control/http/access.decorators';

/**
 * Escopo da portaria: o condomínio é o posto. Vale a empresa toda ou os postos do escopo
 * (escolhidos no perfil ou o posto onde o porteiro trabalha). Equipe e "próprios dados" não
 * se aplicam a condomínios.
 */
export function gateScope(grant: AccessGrant): DataScope {
  if (!grant.scope) throw new Error('Rota da portaria sem permissão declarada');
  return grant.scope;
}

export function canSeeUnit(scope: DataScope, unitId: string): boolean {
  return scope.companyWide || scope.unitIds.includes(unitId);
}

/** Filtro Prisma dos registros com `unitId` dentro do escopo. */
export function unitWhere(scope: DataScope): { unitId?: { in: string[] } } {
  return scope.companyWide ? {} : { unitId: { in: [...scope.unitIds] } };
}

export function outOfScope(): ProblemException {
  return new ProblemException({
    type: ProblemType.OutOfScope,
    title: 'Forbidden',
    status: HttpStatus.FORBIDDEN,
    detail: 'Este condomínio está fora do escopo de dados do seu perfil.',
  });
}

export function assertUnitInScope(grant: AccessGrant, unitId: string): void {
  if (!canSeeUnit(gateScope(grant), unitId)) throw outOfScope();
}

/** A portaria precisa estar ligada no condomínio (alguma função) para cadastrar pessoas. */
export function gateDisabled(): ProblemException {
  return new ProblemException({
    type: ProblemType.Forbidden,
    title: 'Forbidden',
    status: HttpStatus.FORBIDDEN,
    detail: 'A portaria não está ligada neste condomínio. Peça ao administrador para ligar.',
  });
}

export function featureDisabled(label: string): ProblemException {
  return new ProblemException({
    type: ProblemType.GateFeatureDisabled,
    title: 'Forbidden',
    status: HttpStatus.FORBIDDEN,
    detail: `A função "${label}" não está ligada neste condomínio.`,
  });
}

export function agentOffline(detail: string): ProblemException {
  return new ProblemException({
    type: ProblemType.GateAgentOffline,
    title: 'Conflict',
    status: HttpStatus.CONFLICT,
    detail,
  });
}

export function deviceFailed(detail: string): ProblemException {
  return new ProblemException({
    type: ProblemType.GateDeviceFailed,
    title: 'Bad Gateway',
    status: HttpStatus.BAD_GATEWAY,
    detail,
  });
}

// ─── Quem mora: unidade residencial (escopo own_residence, ADR 0031) ───

/** Escopo que só alcança unidades residenciais do condomínio (morador), não ele inteiro. */
export function residenceOnly(scope: DataScope, unitId: string): boolean {
  return !canSeeUnit(scope, unitId) && scope.residenceUnitIds.includes(unitId);
}

/** Filtro por unidade residencial quando o escopo não cobre o condomínio inteiro. */
export function residenceFilter(
  scope: DataScope,
  unitId: string,
): { residenceId?: { in: string[] } } {
  return canSeeUnit(scope, unitId) ? {} : { residenceId: { in: [...scope.residenceIds] } };
}

/**
 * Filtro Prisma de registros com `unitId` e `residenceId` (pessoas, visitantes, veículos):
 * o condomínio no escopo ou a unidade residencial no escopo.
 */
export function personWhere(scope: DataScope): {
  OR?: ({ unitId: { in: string[] } } | { residenceId: { in: string[] } })[];
} {
  if (scope.companyWide) return {};
  return {
    OR: [{ unitId: { in: [...scope.unitIds] } }, { residenceId: { in: [...scope.residenceIds] } }],
  };
}
