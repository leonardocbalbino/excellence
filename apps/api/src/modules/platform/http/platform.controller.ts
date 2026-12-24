import { Controller, Get, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type PlatformCompany,
  type PlatformCompanyCreated,
  platformCompanyCreatedSchema,
  platformCompanyInputSchema,
  platformCompanySchema,
} from '@excellence/shared';
import { z } from 'zod';
import { ZodBody, ZodResponse } from '../../../common/openapi/zod-openapi';
import { AnyAuthenticated } from '../../access-control/http/access.decorators';
import type { AuthPrincipal } from '../../auth/domain/auth-principal';
import { CurrentPrincipal } from '../../auth/http/auth.decorators';
import { PlatformService } from '../application/platform.service';

/** Administração da plataforma (ADR 0030): só o super admin, conferido em cada chamada. */
@ApiTags('platform')
@ApiBearerAuth()
@Controller('platform/companies')
export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  @Get()
  @AnyAuthenticated()
  @ApiOperation({ summary: 'Todas as empresas clientes' })
  @ZodResponse(HttpStatus.OK, z.array(platformCompanySchema))
  list(@CurrentPrincipal() principal: AuthPrincipal): Promise<PlatformCompany[]> {
    return this.platform.companies(principal.userId);
  }

  @Post()
  @AnyAuthenticated()
  @ApiOperation({ summary: 'Cria uma empresa com os perfis padrão e o primeiro administrador' })
  @ZodResponse(HttpStatus.CREATED, platformCompanyCreatedSchema)
  create(
    @CurrentPrincipal() principal: AuthPrincipal,
    @ZodBody(platformCompanyInputSchema) body: z.output<typeof platformCompanyInputSchema>,
  ): Promise<PlatformCompanyCreated> {
    return this.platform.createCompany(principal.userId, body);
  }
}
