import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { RequestContext } from '../../../common/context/request-context';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { FilesService } from '../../files/application/files.service';

const INTERVAL_MS = 6 * 60 * 60_000;
/** Por quanto tempo a foto do evento de acesso fica guardada (plano da portaria, LGPD). */
export const SNAPSHOT_RETENTION_DAYS = 90;
const BATCH = 500;
/** Job sem usuário: o contexto só precisa da empresa para o cliente com tenant. */
const SYSTEM_USER_ID = '00000000-0000-0000-0000-000000000000';

/**
 * Foto do leitor no evento de acesso pode mostrar o rosto de quem passou: depois de
 * {@link SNAPSHOT_RETENTION_DAYS} dias ela sai do storage. O evento continua no histórico,
 * só sem a imagem.
 */
@Injectable()
export class AccessSnapshotCleanup implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AccessSnapshotCleanup.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => {
      void this.run();
    }, INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<number> {
    try {
      const cutoff = new Date(now.getTime() - SNAPSHOT_RETENTION_DAYS * 24 * 60 * 60_000);
      const expired = await this.prisma.accessEvent.findMany({
        where: { snapshotFileId: { not: null }, occurredAt: { lt: cutoff } },
        select: { id: true, companyId: true, snapshotFileId: true },
        orderBy: { occurredAt: 'asc' },
        take: BATCH,
      });
      for (const event of expired) {
        const fileId = event.snapshotFileId;
        if (!fileId) continue;
        // A FK do evento para o arquivo é RESTRICT: solta a referência antes de apagar.
        await this.prisma.accessEvent.update({
          where: { id: event.id },
          data: { snapshotFileId: null },
        });
        await RequestContext.run({ companyId: event.companyId, userId: SYSTEM_USER_ID }, () =>
          this.files.destroy(fileId).catch(() => undefined),
        );
      }
      return expired.length;
    } catch (error) {
      this.logger.warn({ err: error }, 'Falha ao apagar fotos antigas de eventos de acesso');
      return 0;
    }
  }
}
