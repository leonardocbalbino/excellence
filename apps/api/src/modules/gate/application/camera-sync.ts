import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { GateChanges } from './gate-changes';
import { GateSecrets } from './gate-secrets';
import { type MediaCamera, MediaServer } from './media-server';

const INTERVAL_MS = 60_000;

/**
 * Os caminhos criados pela API do MediaMTX vivem só na memória dele. Esta rotina garante que
 * o servidor de vídeo reflita o cadastro (também depois de ele reiniciar): câmeras ativas, em
 * condomínios com a função "câmeras" ligada, de todas as empresas.
 */
@Injectable()
export class CameraSync implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(CameraSync.name);
  private timer: NodeJS.Timeout | null = null;
  private lastError: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly media: MediaServer,
    private readonly secrets: GateSecrets,
    changes: GateChanges,
  ) {
    // Função "câmeras" ligada ou desligada num condomínio: os caminhos mudam.
    changes.subscribe(() => {
      if (this.media.controlConfigured) void this.reconcile();
    });
  }

  onApplicationBootstrap(): void {
    if (!this.media.controlConfigured) return;
    void this.reconcile();
    this.timer = setInterval(() => {
      void this.reconcile();
    }, INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async reconcile(): Promise<void> {
    try {
      const wanted = new Map((await this.wanted()).map((camera) => [camera.id, camera]));
      const existing = new Set(await this.media.listPaths());
      for (const [id, camera] of wanted) {
        if (!existing.has(id)) await this.media.upsertPath(camera, false);
      }
      for (const id of existing) if (!wanted.has(id)) await this.media.deletePath(id);
      if (this.lastError) this.logger.log('Servidor de vídeo sincronizado de novo');
      this.lastError = null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message !== this.lastError) {
        this.logger.warn({ err: error }, 'Falha ao sincronizar o servidor de vídeo');
      }
      this.lastError = message;
    }
  }

  /** Aplica na hora a mudança de uma câmera (o reconciliador corrige se falhar agora). */
  async apply(cameraId: string): Promise<void> {
    if (!this.media.controlConfigured) return;
    try {
      const camera = (await this.wanted(cameraId))[0];
      if (!camera) {
        await this.media.deletePath(cameraId);
        return;
      }
      const existing = await this.media.listPaths();
      await this.media.upsertPath(camera, existing.includes(cameraId));
    } catch (error) {
      this.logger.warn({ err: error, cameraId }, 'Câmera não aplicada no servidor de vídeo agora');
    }
  }

  private async wanted(id?: string): Promise<MediaCamera[]> {
    const rows = await this.prisma.camera.findMany({
      where: {
        ...(id ? { id } : {}),
        enabled: true,
        unit: { isActive: true, gateFeatures: { some: { feature: 'cameras' } } },
      },
      select: {
        id: true,
        mode: true,
        sourceUrlSealed: true,
        rtspTransport: true,
        onDemand: true,
      },
    });
    return rows
      .map((row) => ({
        id: row.id,
        mode: row.mode,
        sourceUrl: this.secrets.open(row.sourceUrlSealed),
        rtspTransport: row.rtspTransport,
        onDemand: row.onDemand,
      }))
      .filter((camera) => camera.mode === 'push' || camera.sourceUrl);
  }
}
