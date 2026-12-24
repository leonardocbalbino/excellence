import { Injectable } from '@nestjs/common';

/**
 * Aviso de que algo mudou no que os leitores de um condomínio devem ter (pessoas, rostos,
 * funções, leitores). O gateway dos agentes escuta e reenvia o estado. Fica separado para os
 * cadastros não dependerem do gateway.
 */
@Injectable()
export class GateChanges {
  private readonly listeners = new Set<(unitId: string) => void>();

  subscribe(listener: (unitId: string) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  unitChanged(unitId: string): void {
    for (const listener of this.listeners) listener(unitId);
  }
}
