import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { RequestContext } from '../../../common/context/request-context';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { AuditService } from '../../audit/application/audit.service';
import { FilesService } from '../../files/application/files.service';

const INTERVAL_MS = 60 * 60_000;
/** Folga depois do fim da visita, para quem sai um pouco depois do horário. */
const GRACE_MS = 60 * 60_000;

/**
 * Rosto de visitante é dado biométrico de uso pontual (ADR 0028): terminada a visita, a foto
 * é apagada do storage. Os leitores já recusam pela validade e o agente remove o cadastro na
 * próxima sincronização.
 */
@Injectable()
export class VisitorFaceCleanup implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(VisitorFaceCleanup.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly audit: AuditService,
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
      const expired = await this.prisma.visitor.findMany({
        where: {
          faceFileId: { not: null },
          validUntil: { lt: new Date(now.getTime() - GRACE_MS) },
        },
        select: { id: true, companyId: true, createdBy: true, faceFileId: true },
        take: 500,
      });
      for (const visitor of expired) {
        const fileId = visitor.faceFileId;
        if (!fileId) continue;
        await RequestContext.run(
          { companyId: visitor.companyId, userId: visitor.createdBy },
          async () => {
            await this.prisma.$transaction(async (tx) => {
              await tx.visitor.update({
                where: { id: visitor.id },
                data: { faceFileId: null, faceHash: null, faceUpdatedAt: null },
              });
              await this.audit.record(
                {
                  action: 'gate.face_expired',
                  resourceType: 'visitor',
                  resourceId: visitor.id,
                  actorUserId: null,
                },
                tx,
              );
            });
            await this.files.destroy(fileId).catch(() => undefined);
          },
        );
      }
      return expired.length;
    } catch (error) {
      this.logger.warn({ err: error }, 'Falha ao apagar rostos de visitas encerradas');
      return 0;
    }
  }
}
