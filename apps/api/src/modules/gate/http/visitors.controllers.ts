import { Controller, Delete, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type DownloadLink,
  downloadLinkSchema,
  type FaceLink,
  faceLinkInputSchema,
  faceLinkSchema,
  type Visitor,
  visitorInputSchema,
  visitorListQuerySchema,
  visitorSchema,
} from '@excellence/shared';
import { z } from 'zod';
import { ZodBody, ZodParam, ZodQuery, ZodResponse } from '../../../common/openapi/zod-openapi';
import {
  Access,
  type AccessGrant,
  RequirePermission,
} from '../../access-control/http/access.decorators';
import { EnrollmentService } from '../application/enrollment.service';
import { VisitorsService } from '../application/visitors.service';

const idParam = z.uuid();

/** Visitantes do condomínio (ADR 0028). */
@ApiTags('gate')
@ApiBearerAuth()
@Controller('visitors')
export class VisitorsController {
  constructor(
    private readonly visitors: VisitorsService,
    private readonly enrollment: EnrollmentService,
  ) {}

  @Get()
  @RequirePermission('visitors:manage')
  @ZodResponse(HttpStatus.OK, z.array(visitorSchema))
  list(
    @ZodQuery(visitorListQuerySchema) query: z.output<typeof visitorListQuerySchema>,
    @Access() grant: AccessGrant,
  ): Promise<Visitor[]> {
    return this.visitors.list(query, grant);
  }

  @Post()
  @RequirePermission('visitors:manage')
  @ZodResponse(HttpStatus.CREATED, visitorSchema)
  create(
    @ZodBody(visitorInputSchema) body: z.output<typeof visitorInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Visitor> {
    return this.visitors.save(null, body, grant);
  }

  @Put(':id')
  @RequirePermission('visitors:manage')
  @ZodResponse(HttpStatus.OK, visitorSchema)
  update(
    @ZodParam('id', idParam) id: string,
    @ZodBody(visitorInputSchema) body: z.output<typeof visitorInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Visitor> {
    return this.visitors.save(id, body, grant);
  }

  @Post(':id/cancel')
  @RequirePermission('visitors:manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancela a visita (sai dos leitores e o rosto é apagado)' })
  @ZodResponse(HttpStatus.OK, visitorSchema)
  cancel(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<Visitor> {
    return this.visitors.cancel(id, grant);
  }

  @Post(':id/face-link')
  @RequirePermission('visitors:manage')
  @ApiOperation({ summary: 'Convite com o link da selfie (vale até o fim da visita)' })
  @ZodResponse(HttpStatus.CREATED, faceLinkSchema)
  createLink(
    @ZodParam('id', idParam) id: string,
    @ZodBody(faceLinkInputSchema) body: z.output<typeof faceLinkInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<FaceLink> {
    return this.enrollment.createFaceLink({ type: 'visitor', id }, body, grant);
  }

  @Get(':id/face')
  @RequirePermission('visitors:manage')
  @ApiOperation({ summary: 'Link temporário da foto do rosto (fica na auditoria)' })
  @ZodResponse(HttpStatus.OK, downloadLinkSchema)
  photo(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<DownloadLink> {
    return this.enrollment.facePhoto({ type: 'visitor', id }, grant);
  }

  @Delete(':id/face')
  @RequirePermission('visitors:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Apaga o rosto do visitante (sai dos leitores)' })
  remove(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<void> {
    return this.enrollment.removeFace({ type: 'visitor', id }, grant);
  }
}
