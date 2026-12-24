/** Conversão entre o campo `datetime-local` (hora local, sem fuso) e o instante ISO da API. */

const pad = (value: number) => String(value).padStart(2, '0');

/** "2026-12-24T10:30" (hora local) a partir de um instante. */
export function toLocalInput(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Instante ISO a partir do campo; vazio ou inválido vira texto vazio (o schema recusa). */
export function fromLocalInput(value: string): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

/** Próximo horário "redondo" (de 15 em 15 minutos) a partir de agora. */
export function nextQuarterHour(now = new Date()): Date {
  const date = new Date(now);
  date.setSeconds(0, 0);
  date.setMinutes(Math.ceil(date.getMinutes() / 15) * 15);
  return date;
}
