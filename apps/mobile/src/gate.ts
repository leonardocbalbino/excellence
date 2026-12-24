import { ApiError, type GateUnit, ProblemType } from '@excellence/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useApi } from '@/services';

/** Chaves das consultas da portaria no app (fase 4, ADR 0025). */
export const gateUnitsKey = ['gate', 'units'] as const;
export const accessPointsKey = ['gate', 'access-points'] as const;
export const accessEventsKey = ['gate', 'access-events'] as const;
export const visitorsKey = ['gate', 'visitors'] as const;

/** Condomínios com portaria no escopo e o escolhido na tela. */
export function useGateUnits() {
  const api = useApi();
  const units = useQuery({ queryKey: gateUnitsKey, queryFn: () => api.gate.units() });
  const [chosen, setChosen] = useState<string | null>(null);
  const list = units.data ?? [];
  const unit: GateUnit | null = list.find((u) => u.id === chosen) ?? list[0] ?? null;
  return { units, list, unit, choose: setChosen };
}

/** Recurso do condomínio fora do escopo (ex.: morador consultando os portões). */
export function isOutOfScope(error: unknown): boolean {
  return error instanceof ApiError && error.problem.type === ProblemType.OutOfScope;
}

/** "24/12 14:30" no horário do aparelho. */
export function shortDateTime(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Períodos prontos para a visita (sem seletor de data nativo). */
export const VISIT_PRESETS = [
  { key: 'now', label: 'Agora (4 horas)' },
  { key: 'today', label: 'Hoje até 23:59' },
  { key: 'tomorrow', label: 'Amanhã, o dia todo' },
] as const;
export type VisitPreset = (typeof VISIT_PRESETS)[number]['key'];

export function visitWindow(
  preset: VisitPreset,
  now = new Date(),
): { validFrom: string; validUntil: string } {
  const start = new Date(now);
  start.setSeconds(0, 0);
  if (preset === 'now') {
    return {
      validFrom: start.toISOString(),
      validUntil: new Date(start.getTime() + 4 * 3600_000).toISOString(),
    };
  }
  const endOfDay = (d: Date) => {
    const end = new Date(d);
    end.setHours(23, 59, 0, 0);
    return end;
  };
  if (preset === 'today') {
    return { validFrom: start.toISOString(), validUntil: endOfDay(start).toISOString() };
  }
  const tomorrow = new Date(start);
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(0, 0, 0, 0);
  return { validFrom: tomorrow.toISOString(), validUntil: endOfDay(tomorrow).toISOString() };
}
