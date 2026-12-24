const env = process.env;

function required(name: string): string {
  const v = env[name];
  if (!v) {
    console.error(`Variável ${name} não definida. Veja o .env.example`);
    process.exit(1);
  }
  return v;
}

const cloudUrl = required('CLOUD_URL').replace(/\/+$/, '');

export const config = {
  /** Endereço do Excellence, ex.: https://gestaoexcellence.com.br (em testes, http://IP:porta). */
  cloudUrl,
  apiUrl: `${cloudUrl}/api/v1`,
  wsUrl: `${cloudUrl.replace(/^http/, 'ws')}/api/v1/gate/agent/ws`,
  /** Token gerado no site (Portaria › Equipamentos › Agentes). */
  token: required('AGENT_TOKEN'),
  dataDir: env.DATA_DIR ?? './data',
  /** Intervalo da verificação/sincronização periódica dos leitores. */
  syncIntervalMs: Number(env.SYNC_INTERVAL_MS ?? 60_000),
  /** Simulador: gera eventos de acesso aleatórios (para testar sem equipamento). */
  simulatorRandomEvents: env.SIMULATOR_EVENTS !== 'false',
  simulatorIntervalMs: Number(env.SIMULATOR_INTERVAL_MS ?? 40_000),
};

export const VERSION = '1.0.0';

export function log(scope: string, ...args: unknown[]) {
  console.log(new Date().toISOString(), `[${scope}]`, ...args);
}
