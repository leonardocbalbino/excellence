import type { AccessPointConfig } from '../protocol.ts';
import { IntelbrasDriver } from './intelbras.ts';
import { SimulatorDriver } from './simulator.ts';
import type { AccessDriver } from './types.ts';

/** Registro de drivers. Nova marca/modelo = nova classe + uma linha aqui. */
export function createDriver(cfg: AccessPointConfig): AccessDriver {
  switch (cfg.driver) {
    case 'intelbras':
      return new IntelbrasDriver(cfg);
    case 'simulator':
      return new SimulatorDriver(cfg);
    default:
      throw new Error(`driver desconhecido: ${(cfg as { driver: string }).driver}`);
  }
}
