import type { PatrolCheckin, PatrolRun, PatrolSlotStatus } from '@excellence/shared';

/** Textos das rondas na gestão (iguais aos do site). */
export const SLOT_STATUS: Record<PatrolSlotStatus, string> = {
  upcoming: 'Prevista',
  in_progress: 'Em andamento',
  done: 'Feita',
  missed: 'Não iniciada',
};

export const SLOT_TONE: Record<PatrolSlotStatus, 'muted' | 'primary' | 'warning' | 'success'> = {
  upcoming: 'muted',
  in_progress: 'primary',
  done: 'success',
  missed: 'warning',
};

/** "Atrasada 12 min", "Concluída", "Em andamento"… */
export function runStatusText(run: PatrolRun): string {
  // Pontos todos lidos, falta só o funcionário tocar em "Concluir".
  if (run.status === 'in_progress' && run.checked >= run.total) return 'Aguardando conclusão';
  if (run.status === 'in_progress' && run.lateMinutes > 0) {
    return `Atrasada ${String(run.lateMinutes)} min`;
  }
  return { in_progress: 'Em andamento', completed: 'Concluída', incomplete: 'Incompleta' }[
    run.status
  ];
}

export function runStatusTone(run: PatrolRun): 'primary' | 'warning' | 'success' {
  if (run.status === 'completed') return 'success';
  if (run.status === 'incomplete' || run.lateMinutes > 0) return 'warning';
  return 'primary';
}

/** Hora local (HH:MM) de um instante no fuso do posto. */
export function zonedTime(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(iso));
  } catch {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
}

/** Onde o check-in foi feito, em relação à localização cadastrada do ponto. */
export const CHECKIN_LOCATION: Record<PatrolCheckin['geofenceStatus'], string> = {
  inside: 'No local do ponto',
  outside: 'Longe do ponto',
  no_location: 'Sem localização do aparelho',
  no_fence: 'Ponto sem localização cadastrada',
};

/** "2026-12-22" + 1 → "2026-12-23". */
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
