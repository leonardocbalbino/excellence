import { Controller, Delete, Get, HttpCode, HttpStatus, Post, Put, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type Camera,
  cameraInputSchema,
  cameraSchema,
  type CameraStatus,
  cameraStatusSchema,
  type CameraStream,
  cameraStreamSchema,
} from '@excellence/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { ZodBody, ZodParam, ZodResponse } from '../../../common/openapi/zod-openapi';
import { AppConfig } from '../../../config/app-config';
import {
  Access,
  type AccessGrant,
  RequirePermission,
} from '../../access-control/http/access.decorators';
import { Public } from '../../auth/http/auth.decorators';
import { CamerasService } from '../application/cameras.service';

const idParam = z.uuid();

@ApiTags('gate')
@ApiBearerAuth()
@Controller()
export class CamerasController {
  constructor(private readonly cameras: CamerasService) {}

  @Get('units/:unitId/cameras')
  @RequirePermission('gate:read')
  @ZodResponse(HttpStatus.OK, z.array(cameraSchema))
  list(
    @ZodParam('unitId', idParam) unitId: string,
    @Access() grant: AccessGrant,
  ): Promise<Camera[]> {
    return this.cameras.list(unitId, grant);
  }

  @Post('units/:unitId/cameras')
  @RequirePermission('gate_devices:manage')
  @ZodResponse(HttpStatus.CREATED, cameraSchema)
  create(
    @ZodParam('unitId', idParam) unitId: string,
    @ZodBody(cameraInputSchema) body: z.output<typeof cameraInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Camera> {
    return this.cameras.save(null, unitId, body, grant);
  }

  @Put('cameras/:id')
  @RequirePermission('gate_devices:manage')
  @ZodResponse(HttpStatus.OK, cameraSchema)
  update(
    @ZodParam('id', idParam) id: string,
    @ZodBody(cameraInputSchema) body: z.output<typeof cameraInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Camera> {
    return this.cameras.save(id, null, body, grant);
  }

  @Delete('cameras/:id')
  @RequirePermission('gate_devices:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<void> {
    return this.cameras.remove(id, grant);
  }

  @Post('cameras/:id/key')
  @RequirePermission('gate_devices:manage')
  @ApiOperation({ summary: 'Gera uma chave nova de envio (o DVR precisa ser reconfigurado)' })
  @ZodResponse(HttpStatus.CREATED, cameraSchema)
  rotateKey(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<Camera> {
    return this.cameras.rotateKey(id, grant);
  }

  @Post('cameras/:id/stream')
  @RequirePermission('gate:read')
  @ApiOperation({ summary: 'Token de mídia e endereços para assistir a câmera' })
  @ZodResponse(HttpStatus.CREATED, cameraStreamSchema)
  stream(
    @ZodParam('id', idParam) id: string,
    @Access() grant: AccessGrant,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CameraStream> {
    res.setHeader('Cache-Control', 'no-store');
    return this.cameras.stream(id, grant);
  }

  @Get('cameras/:id/status')
  @RequirePermission('gate:read')
  @ZodResponse(HttpStatus.OK, cameraStatusSchema)
  status(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<CameraStatus> {
    return this.cameras.status(id, grant);
  }
}

const mediaAuthSchema = z
  .object({
    user: z.string().optional(),
    password: z.string().optional(),
    token: z.string().optional(),
    ip: z.string().optional(),
    action: z.string().optional(),
    path: z.string().optional(),
    protocol: z.string().optional(),
    query: z.string().optional(),
  })
  .loose();

/**
 * Autorização do servidor de vídeo (MediaMTX, `authMethod: http`): 2xx libera, o resto nega.
 * Só aceita chamadas diretas da máquina do MediaMTX (sem passar pelo nginx).
 */
@ApiExcludeController()
@Controller('gate/media')
export class MediaAuthController {
  private readonly allowed: string[];

  constructor(
    private readonly cameras: CamerasService,
    config: AppConfig,
  ) {
    this.allowed = config
      .get('MEDIAMTX_AUTH_ALLOW')
      .split(',')
      .map((prefix) => prefix.trim())
      .filter(Boolean);
  }

  @Post('auth')
  @Public()
  async auth(
    @ZodBody(mediaAuthSchema) body: z.output<typeof mediaAuthSchema>,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const source = req.socket.remoteAddress ?? '';
    // Pelo nginx sempre chega X-Forwarded-For: quem vem de fora nunca usa esta rota.
    const direct = !req.headers['x-forwarded-for'];
    const fromMediaServer = direct && this.allowed.some((prefix) => source.startsWith(prefix));
    const ok = fromMediaServer && (await this.cameras.authorize(body).catch(() => false));
    res.status(ok ? HttpStatus.OK : HttpStatus.UNAUTHORIZED).end();
  }
}
