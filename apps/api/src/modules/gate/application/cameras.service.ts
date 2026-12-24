import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import {
  type Camera,
  type cameraInputSchema,
  type CameraStatus,
  type CameraStream,
  ProblemType,
} from '@excellence/shared';
import type { z } from 'zod';
import { generateOpaqueToken, safeEqual } from '../../../common/crypto/tokens';
import { ProblemException } from '../../../common/errors/problem.exception';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { TenantPrismaService } from '../../../infrastructure/prisma/tenant-prisma.service';
import type { AccessGrant } from '../../access-control/http/access.decorators';
import { AuditService } from '../../audit/application/audit.service';
import { invalidReference } from '../../organization/application/catalog-rules';
import { CameraSync } from './camera-sync';
import { GateFeaturesService } from './gate-features.service';
import { assertUnitInScope, canSeeUnit, gateScope, unitWhere } from './gate-scope';
import { GateSecrets } from './gate-secrets';
import { MediaServer } from './media-server';

type CameraInput = z.output<typeof cameraInputSchema>;

/** Pedido de autorização do MediaMTX (authMethod: http). */
export interface MediaAuthRequest {
  user?: string;
  password?: string;
  token?: string;
  ip?: string;
  action?: string;
  path?: string;
  protocol?: string;
  query?: string;
}

const SELECT = {
  id: true,
  unitId: true,
  name: true,
  mode: true,
  sourceUrlSealed: true,
  rtspTransport: true,
  onDemand: true,
  streamKey: true,
  enabled: true,
  position: true,
} as const;

interface Row {
  id: string;
  unitId: string;
  name: string;
  mode: Camera['mode'];
  sourceUrlSealed: string | null;
  rtspTransport: Camera['rtspTransport'];
  onDemand: boolean;
  streamKey: string;
  enabled: boolean;
  position: number;
}

/** Endereço do DVR sem a senha, para mostrar na tela. */
export function maskUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.password) parsed.password = '***';
    return parsed.toString();
  } catch {
    return url.replace(/:\/\/([^:/@]+):[^@]*@/, '://$1:***@');
  }
}

function videoUnavailable(): ProblemException {
  return new ProblemException({
    type: ProblemType.VideoServerUnavailable,
    title: 'Service Unavailable',
    status: HttpStatus.SERVICE_UNAVAILABLE,
    detail: 'O servidor de vídeo não está configurado. Fale com o suporte.',
  });
}

/**
 * Câmeras do condomínio (ADR 0027). Cadastrar exige `gate_devices:manage`; assistir exige
 * `gate:read` no escopo e a função "câmeras" ligada. Quem assiste recebe um token de mídia
 * curto e só daquela câmera; o MediaMTX confere o token aqui a cada conexão.
 */
@Injectable()
export class CamerasService {
  constructor(
    private readonly db: TenantPrismaService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly features: GateFeaturesService,
    private readonly secrets: GateSecrets,
    private readonly media: MediaServer,
    private readonly sync: CameraSync,
  ) {}

  async list(unitId: string, grant: AccessGrant): Promise<Camera[]> {
    assertUnitInScope(grant, unitId);
    const manages = this.manages(grant, unitId);
    const rows = await this.db.client.camera.findMany({
      where: { unitId, ...(manages ? {} : { enabled: true }) },
      select: SELECT,
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => this.toCamera(row, manages));
  }

  async save(
    id: string | null,
    unitId: string | null,
    input: CameraInput,
    grant: AccessGrant,
  ): Promise<Camera> {
    const before = id ? await this.find(id, grant) : null;
    const targetUnit = before?.unitId ?? unitId;
    if (!targetUnit) throw new NotFoundException('Condomínio não informado.');
    await this.features.assertGateUnit(targetUnit, grant);
    const sourceUrl = input.sourceUrl === '' ? null : (input.sourceUrl ?? null);
    if (input.mode === 'pull' && !sourceUrl && !before?.sourceUrlSealed) {
      throw invalidReference('sourceUrl', 'Informe o endereço RTSP do DVR.');
    }
    const data = {
      name: input.name,
      mode: input.mode,
      rtspTransport: input.rtspTransport,
      onDemand: input.onDemand,
      enabled: input.enabled,
      position: input.position,
      ...(sourceUrl ? { sourceUrlSealed: this.secrets.seal(sourceUrl) } : {}),
      ...(input.mode === 'push' ? { sourceUrlSealed: null } : {}),
    };
    const row = await this.db.client.$transaction(async (tx) => {
      const saved = before
        ? await tx.camera.update({ where: { id: before.id }, data, select: SELECT })
        : await tx.camera.create({
            data: {
              ...data,
              companyId: grant.companyId,
              unitId: targetUnit,
              streamKey: generateOpaqueToken(16),
            },
            select: SELECT,
          });
      await this.audit.record(
        {
          action: before ? 'gate.camera_updated' : 'gate.camera_created',
          resourceType: 'camera',
          resourceId: saved.id,
          metadata: {
            unitId: saved.unitId,
            name: saved.name,
            mode: saved.mode,
            enabled: saved.enabled,
            sourceChanged: Boolean(sourceUrl),
          },
        },
        tx,
      );
      return saved;
    });
    await this.sync.apply(row.id);
    return this.toCamera(row, true);
  }

  async remove(id: string, grant: AccessGrant): Promise<void> {
    const camera = await this.find(id, grant);
    await this.db.client.$transaction(async (tx) => {
      await tx.camera.delete({ where: { id } });
      await this.audit.record(
        {
          action: 'gate.camera_removed',
          resourceType: 'camera',
          resourceId: id,
          metadata: { unitId: camera.unitId, name: camera.name },
        },
        tx,
      );
    });
    await this.sync.apply(id);
  }

  /** Nova chave de envio: o DVR precisa ser configurado de novo. */
  async rotateKey(id: string, grant: AccessGrant): Promise<Camera> {
    await this.find(id, grant);
    const row = await this.db.client.camera.update({
      where: { id },
      data: { streamKey: generateOpaqueToken(16) },
      select: SELECT,
    });
    await this.audit.record({
      action: 'gate.camera_key_rotated',
      resourceType: 'camera',
      resourceId: id,
    });
    return this.toCamera(row, true);
  }

  async stream(id: string, grant: AccessGrant): Promise<CameraStream> {
    const camera = await this.find(id, grant);
    if (!camera.enabled) throw new NotFoundException('Câmera desativada.');
    await this.features.assertFeature(camera.unitId, 'cameras');
    if (!this.media.configured) throw videoUnavailable();
    const { token, expiresAt } = await this.media.signToken({
      userId: grant.userId,
      companyId: grant.companyId,
      cameraId: camera.id,
    });
    return { token, expiresAt: expiresAt.toISOString(), ...this.media.streamUrls(camera.id) };
  }

  async status(id: string, grant: AccessGrant): Promise<CameraStatus> {
    const camera = await this.find(id, grant);
    if (!this.media.controlConfigured) {
      return { available: false, online: false, readers: 0, since: null };
    }
    try {
      const status = await this.media.pathStatus(camera.id);
      return { available: true, ...status };
    } catch {
      return { available: false, online: false, readers: 0, since: null };
    }
  }

  /**
   * Autorização pedida pelo MediaMTX a cada publicação ou visualização. Sem contexto de
   * usuário: a câmera e o token dizem a empresa. Devolve true para liberar.
   */
  async authorize(request: MediaAuthRequest): Promise<boolean> {
    const cameraId = request.path ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(cameraId)) return false;
    const camera = await this.prisma.camera.findFirst({
      where: {
        id: cameraId,
        enabled: true,
        unit: { isActive: true, gateFeatures: { some: { feature: 'cameras' } } },
      },
      select: { id: true, companyId: true, mode: true, streamKey: true },
    });
    if (!camera) return false;
    const query = new URLSearchParams(request.query ?? '');
    switch (request.action) {
      case 'publish': {
        // DVRs que só têm usuário e senha mandam a chave no campo senha.
        const key = query.get('key') ?? request.password ?? '';
        return camera.mode === 'push' && safeEqual(key, camera.streamKey);
      }
      case 'read':
      case 'playback': {
        // Token no header (WebRTC), na senha (Basic) ou em ?token= (HLS no app); vazio não conta.
        const raw = [request.token, request.password, query.get('token')].find(Boolean);
        const token = await this.media.verifyToken(raw);
        if (token?.cameraId !== camera.id || token.companyId !== camera.companyId) return false;
        // Usuário desligado depois de pegar o token perde o vídeo na próxima conexão.
        const user = await this.prisma.user.findFirst({
          where: { id: token.userId, companyId: camera.companyId, isActive: true },
          select: { id: true },
        });
        return user !== null;
      }
      default:
        return false;
    }
  }

  private manages(grant: AccessGrant, unitId: string): boolean {
    const scope = grant.access?.permissions.get('gate_devices:manage');
    return scope ? canSeeUnit(scope, unitId) : false;
  }

  private async find(id: string, grant: AccessGrant): Promise<Row> {
    const row = await this.db.client.camera.findFirst({
      where: { id, ...unitWhere(gateScope(grant)) },
      select: SELECT,
    });
    if (!row) throw new NotFoundException('Câmera não encontrada.');
    return row;
  }

  private toCamera(row: Row, manages: boolean): Camera {
    return {
      id: row.id,
      unitId: row.unitId,
      name: row.name,
      mode: row.mode,
      sourceUrl: manages ? maskUrl(this.secrets.open(row.sourceUrlSealed)) : null,
      rtspTransport: row.rtspTransport,
      onDemand: row.onDemand,
      enabled: row.enabled,
      position: row.position,
      publish: manages && row.mode === 'push' ? this.media.publishInfo(row) : null,
    };
  }
}
