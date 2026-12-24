import { Controller, Delete, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  type GateUnit,
  gateUnitSchema,
  type Residence,
  residenceInputSchema,
  residenceSchema,
  type Resident,
  residentInputSchema,
  residentListQuerySchema,
  residentSchema,
  type UnitGateFeatures,
  unitGateFeaturesInputSchema,
  unitGateFeaturesSchema,
} from '@excellence/shared';
import { z } from 'zod';
import { ZodBody, ZodParam, ZodQuery, ZodResponse } from '../../../common/openapi/zod-openapi';
import {
  Access,
  type AccessGrant,
  RequirePermission,
} from '../../access-control/http/access.decorators';
import { GateFeaturesService } from '../application/gate-features.service';
import { ResidencesService } from '../application/residences.service';
import { ResidentsService } from '../application/residents.service';

const idParam = z.uuid();

@ApiTags('gate')
@ApiBearerAuth()
@Controller('gate')
export class GateUnitsController {
  constructor(private readonly features: GateFeaturesService) {}

  @Get('units')
  @RequirePermission('residents:read')
  @ZodResponse(HttpStatus.OK, z.array(gateUnitSchema))
  units(@Access() grant: AccessGrant): Promise<GateUnit[]> {
    return this.features.units(grant);
  }
}

@ApiTags('gate')
@ApiBearerAuth()
@Controller('units/:unitId/gate-features')
export class UnitGateFeaturesController {
  constructor(private readonly features: GateFeaturesService) {}

  @Get()
  @RequirePermission('units:read')
  @ZodResponse(HttpStatus.OK, unitGateFeaturesSchema)
  get(@ZodParam('unitId', idParam) unitId: string): Promise<UnitGateFeatures> {
    return this.features.get(unitId);
  }

  @Put()
  @RequirePermission('gate_features:manage')
  @ZodResponse(HttpStatus.OK, unitGateFeaturesSchema)
  set(
    @ZodParam('unitId', idParam) unitId: string,
    @ZodBody(unitGateFeaturesInputSchema) body: z.output<typeof unitGateFeaturesInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<UnitGateFeatures> {
    return this.features.set(unitId, body.enabled, grant);
  }
}

@ApiTags('gate')
@ApiBearerAuth()
@Controller('units/:unitId/residences')
export class ResidencesController {
  constructor(private readonly residences: ResidencesService) {}

  @Get()
  @RequirePermission('residents:read')
  @ZodResponse(HttpStatus.OK, z.array(residenceSchema))
  list(
    @ZodParam('unitId', idParam) unitId: string,
    @Access() grant: AccessGrant,
  ): Promise<Residence[]> {
    return this.residences.list(unitId, grant);
  }

  @Post()
  @RequirePermission('residents:manage')
  @ZodResponse(HttpStatus.CREATED, residenceSchema)
  create(
    @ZodParam('unitId', idParam) unitId: string,
    @ZodBody(residenceInputSchema) body: z.output<typeof residenceInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Residence> {
    return this.residences.save(unitId, null, body, grant);
  }

  @Put(':id')
  @RequirePermission('residents:manage')
  @ZodResponse(HttpStatus.OK, residenceSchema)
  update(
    @ZodParam('unitId', idParam) unitId: string,
    @ZodParam('id', idParam) id: string,
    @ZodBody(residenceInputSchema) body: z.output<typeof residenceInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Residence> {
    return this.residences.save(unitId, id, body, grant);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission('residents:manage')
  remove(
    @ZodParam('unitId', idParam) unitId: string,
    @ZodParam('id', idParam) id: string,
    @Access() grant: AccessGrant,
  ): Promise<void> {
    return this.residences.remove(unitId, id, grant);
  }
}

@ApiTags('gate')
@ApiBearerAuth()
@Controller('residents')
export class ResidentsController {
  constructor(private readonly residents: ResidentsService) {}

  @Get()
  @RequirePermission('residents:read')
  @ZodResponse(HttpStatus.OK, z.array(residentSchema))
  list(
    @ZodQuery(residentListQuerySchema) query: z.output<typeof residentListQuerySchema>,
    @Access() grant: AccessGrant,
  ): Promise<Resident[]> {
    return this.residents.list(query, grant);
  }

  @Get(':id')
  @RequirePermission('residents:read')
  @ZodResponse(HttpStatus.OK, residentSchema)
  get(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<Resident> {
    return this.residents.get(id, grant);
  }

  @Post()
  @RequirePermission('residents:manage')
  @ZodResponse(HttpStatus.CREATED, residentSchema)
  create(
    @ZodBody(residentInputSchema) body: z.output<typeof residentInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Resident> {
    return this.residents.save(null, body, grant);
  }

  @Put(':id')
  @RequirePermission('residents:manage')
  @ZodResponse(HttpStatus.OK, residentSchema)
  update(
    @ZodParam('id', idParam) id: string,
    @ZodBody(residentInputSchema) body: z.output<typeof residentInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Resident> {
    return this.residents.save(id, body, grant);
  }
}
