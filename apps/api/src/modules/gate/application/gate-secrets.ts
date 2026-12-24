import { Injectable } from '@nestjs/common';
import { SecretBox } from '../../../common/crypto/secret-box';
import { AppConfig } from '../../../config/app-config';

/**
 * Cifra das senhas dos equipamentos (leitores, DVR) guardadas no banco. Usa a mesma chave
 * dos segredos do MFA: a senha só volta em claro para o agente do próprio condomínio.
 */
@Injectable()
export class GateSecrets {
  private readonly box: SecretBox;

  constructor(config: AppConfig) {
    this.box = new SecretBox(config.get('MFA_ENCRYPTION_KEY'));
  }

  seal(plain: string): string {
    return this.box.seal(plain);
  }

  open(sealed: string | null): string | null {
    return sealed ? this.box.open(sealed) : null;
  }
}
