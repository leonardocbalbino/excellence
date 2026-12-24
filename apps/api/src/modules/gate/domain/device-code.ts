import { randomInt } from 'node:crypto';

/**
 * Código gravado como UserID nos leitores. Só dígitos (alguns firmwares recusam letras),
 * com um prefixo por tipo para não colidir no mesmo leitor: 1 = pessoa do condomínio,
 * 2 = visitante, 3 = veículo.
 */
export const DEVICE_CODE_PREFIX = { resident: '1', visitor: '2', vehicle: '3' } as const;

export function newDeviceCode(kind: keyof typeof DEVICE_CODE_PREFIX): string {
  return `${DEVICE_CODE_PREFIX[kind]}${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
}

/** Token do agente: "agt_<id>.<segredo>". Devolve as partes ou null se o formato não bate. */
export function parseAgentToken(raw: string | undefined): { id: string; secret: string } | null {
  const match = /^agt_([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,})$/.exec(raw ?? '');
  const [, id, secret] = match ?? [];
  return id && secret ? { id, secret } : null;
}
