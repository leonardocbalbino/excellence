import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiExcludeController, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type DownloadLink,
  downloadLinkSchema,
  type FaceLink,
  faceLinkInputSchema,
  faceLinkSchema,
  type PublicEnrollment,
  type ResidentAccountCreated,
  residentAccountCreatedSchema,
  residentAccountInputSchema,
  publicEnrollmentSchema,
  publicFaceSubmitSchema,
  publicFaceUploadSchema,
  type UploadTicket,
  uploadTicketSchema,
} from '@excellence/shared';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { RequestContext } from '../../../common/context/request-context';
import { ZodBody, ZodParam, ZodResponse } from '../../../common/openapi/zod-openapi';
import {
  Access,
  type AccessGrant,
  RequirePermission,
} from '../../access-control/http/access.decorators';
import { Public } from '../../auth/http/auth.decorators';
import { EnrollmentService } from '../application/enrollment.service';
import { GateAgentsService } from '../application/gate-agents.service';
import { GateStateService } from '../application/gate-state.service';
import { ResidentAccountsService } from '../application/resident-accounts.service';

const idParam = z.uuid();
const codeParam = z.string().min(1).max(100);

@ApiTags('gate')
@ApiBearerAuth()
@Controller('residents/:id')
export class ResidentFaceController {
  constructor(private readonly enrollment: EnrollmentService) {}

  @Post('face-link')
  @RequirePermission('residents:manage')
  @ApiOperation({ summary: 'Gera o link do cadastro facial (o anterior deixa de valer)' })
  @ZodResponse(HttpStatus.CREATED, faceLinkSchema)
  createLink(
    @ZodParam('id', idParam) id: string,
    @ZodBody(faceLinkInputSchema) body: z.output<typeof faceLinkInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<FaceLink> {
    return this.enrollment.createFaceLink({ type: 'resident', id }, body, grant);
  }

  @Get('face')
  @RequirePermission('residents:manage')
  @ApiOperation({ summary: 'Link temporário da foto do rosto (fica na auditoria)' })
  @ZodResponse(HttpStatus.OK, downloadLinkSchema)
  photo(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<DownloadLink> {
    return this.enrollment.facePhoto({ type: 'resident', id }, grant);
  }

  @Delete('face')
  @RequirePermission('residents:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Apaga o rosto cadastrado (sai dos leitores)' })
  remove(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<void> {
    return this.enrollment.removeFace({ type: 'resident', id }, grant);
  }
}

/** Login de quem mora: morador ou síndico (ADR 0031). */
@ApiTags('gate')
@ApiBearerAuth()
@Controller('residents/:id/account')
export class ResidentAccountController {
  constructor(private readonly accounts: ResidentAccountsService) {}

  @Post()
  @RequirePermission('residents:manage')
  @ApiOperation({ summary: 'Dá acesso ao sistema (morador ou síndico) com senha temporária' })
  @ZodResponse(HttpStatus.CREATED, residentAccountCreatedSchema)
  create(
    @ZodParam('id', idParam) id: string,
    @ZodBody(residentAccountInputSchema) body: z.output<typeof residentAccountInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<ResidentAccountCreated> {
    return this.accounts.create(id, body.role, grant);
  }

  @Delete()
  @RequirePermission('residents:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Desativa o acesso de quem mora (as sessões abertas caem)' })
  disable(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<void> {
    return this.accounts.disable(id, grant);
  }
}

/** Página pública do link (sem login): o código longo e de uso único é a credencial. */
@ApiTags('public')
@Controller('public/enrollment/:code')
export class PublicEnrollmentController {
  constructor(private readonly enrollment: EnrollmentService) {}

  @Get()
  @Public()
  @ZodResponse(HttpStatus.OK, publicEnrollmentSchema)
  get(
    @ZodParam('code', codeParam) code: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PublicEnrollment> {
    res.setHeader('Cache-Control', 'no-store');
    return this.enrollment.publicGet(code);
  }

  @Post('face-upload')
  @Public()
  @ZodResponse(HttpStatus.CREATED, uploadTicketSchema)
  upload(
    @ZodParam('code', codeParam) code: string,
    @ZodBody(publicFaceUploadSchema) body: z.output<typeof publicFaceUploadSchema>,
  ): Promise<UploadTicket> {
    return this.enrollment.publicUpload(code, body);
  }

  @Post('face')
  @Public()
  @HttpCode(HttpStatus.NO_CONTENT)
  submit(
    @ZodParam('code', codeParam) code: string,
    @ZodBody(publicFaceSubmitSchema) body: z.output<typeof publicFaceSubmitSchema>,
    @Req() req: Request,
  ): Promise<void> {
    return this.enrollment.publicSubmit(code, body, {
      ip: req.ip ?? null,
      userAgent: req.get('user-agent') ?? null,
    });
  }
}

/** Foto do rosto para o agente gravar no leitor. Autentica pelo token do agente. */
@ApiExcludeController()
@Controller('gate/agent')
export class AgentFacesController {
  constructor(
    private readonly agents: GateAgentsService,
    private readonly state: GateStateService,
  ) {}

  @Get('faces/:personId')
  @Public()
  async face(
    @ZodParam('personId', z.string().max(64)) personId: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const header = req.get('authorization') ?? '';
    const agent = await this.agents.verifyToken(
      header.startsWith('Bearer ') ? header.slice(7) : undefined,
    );
    if (!agent) {
      res.status(HttpStatus.UNAUTHORIZED).end();
      return;
    }
    const content = await RequestContext.run(
      { companyId: agent.companyId, userId: agent.createdBy },
      () => this.state.face(agent, personId),
    );
    if (!content) throw new NotFoundException('Rosto não encontrado.');
    res.setHeader('Cache-Control', 'no-store');
    res.type('image/jpeg').send(content);
  }
}
