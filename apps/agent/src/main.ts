import { CloudClient } from './cloud.ts';
import { config, log, VERSION } from './config.ts';
import { Reconciler } from './reconciler.ts';

/**
 * Agente local da portaria.
 * Roda num mini PC no condomínio, na mesma rede dos leitores faciais.
 * Conecta PARA FORA na nuvem: nenhuma porta precisa ser aberta no condomínio.
 */
log('agente', `iniciando v${VERSION} → ${config.cloudUrl}`);

const cloud = new CloudClient();
const reconciler = new Reconciler(cloud);

cloud.handlers({
  onState: (s) => {
    log(
      'nuvem',
      `estado recebido: ${s.accessPoints.length} ponto(s) de acesso, ${s.people.length} pessoa(s) autorizada(s)`,
    );
    reconciler.applyState(s.accessPoints, s.people);
  },
  onCommand: async (c) => {
    switch (c.cmd) {
      case 'door.open':
        return { ok: true, data: await reconciler.openDoor(c.args.accessPointId) };
      case 'resync':
        await reconciler.resync(c.args.accessPointId);
        return { ok: true };
      default:
        return { ok: false, error: 'comando desconhecido' };
    }
  },
});

cloud.connect();

// Verificação periódica: leitores que voltaram, falhas a tentar de novo.
setInterval(() => void reconciler.run(), config.syncIntervalMs);
// Status (online/sincronizado) para o painel.
setInterval(() => reconciler.reportStatus(), 15_000);

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => process.exit(0));
