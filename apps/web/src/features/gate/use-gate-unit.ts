import { ApiError, ProblemType } from '@excellence/shared';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { useApi } from '@/lib/services';
import { accessPointsQueryKey, gateUnitsQueryKey } from './query-keys';

/**
 * Condomínio escolhido nas telas da portaria (`?posto=` no endereço). Sem escolha, o primeiro
 * da lista; o porteiro só tem o condomínio onde trabalha.
 */
export function useGateUnit() {
  const api = useApi();
  const [params, setParams] = useSearchParams();
  const units = useQuery({ queryKey: gateUnitsQueryKey, queryFn: () => api.gate.units() });
  const list = units.data ?? [];
  const unit = list.find((u) => u.id === params.get('posto')) ?? list[0] ?? null;
  return {
    units,
    list,
    unit,
    select: (id: string) => setParams({ posto: id }, { replace: true }),
  };
}

export function useAccessPoints(unitId: string) {
  const api = useApi();
  return useQuery({
    queryKey: [...accessPointsQueryKey, unitId],
    queryFn: () => api.gate.accessPoints(unitId),
    refetchInterval: 15_000,
  });
}

/** Recurso do condomínio fora do escopo (ex.: morador consultando os portões). */
export function isOutOfScope(error: unknown): boolean {
  return error instanceof ApiError && error.problem.type === ProblemType.OutOfScope;
}
