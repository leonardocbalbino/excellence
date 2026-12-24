import { Controller, Delete, Get, HttpStatus, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type Vehicle,
  vehicleInputSchema,
  vehicleListQuerySchema,
  vehicleSchema,
  vehicleTagInputSchema,
} from '@excellence/shared';
import { z } from 'zod';
import { ZodBody, ZodParam, ZodQuery, ZodResponse } from '../../../common/openapi/zod-openapi';
import {
  Access,
  type AccessGrant,
  RequirePermission,
} from '../../access-control/http/access.decorators';
import { VehiclesService } from '../application/vehicles.service';

const idParam = z.uuid();

/** Veículos e tags veiculares (ADR 0029). */
@ApiTags('gate')
@ApiBearerAuth()
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get()
  @RequirePermission('residents:read')
  @ZodResponse(HttpStatus.OK, z.array(vehicleSchema))
  list(
    @ZodQuery(vehicleListQuerySchema) query: z.output<typeof vehicleListQuerySchema>,
    @Access() grant: AccessGrant,
  ): Promise<Vehicle[]> {
    return this.vehicles.list(query, grant);
  }

  @Post()
  @RequirePermission('vehicles:manage')
  @ZodResponse(HttpStatus.CREATED, vehicleSchema)
  create(
    @ZodBody(vehicleInputSchema) body: z.output<typeof vehicleInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Vehicle> {
    return this.vehicles.save(null, body, grant);
  }

  @Put(':id')
  @RequirePermission('vehicles:manage')
  @ZodResponse(HttpStatus.OK, vehicleSchema)
  update(
    @ZodParam('id', idParam) id: string,
    @ZodBody(vehicleInputSchema) body: z.output<typeof vehicleInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Vehicle> {
    return this.vehicles.save(id, body, grant);
  }

  @Put(':id/tag')
  @RequirePermission('vehicles:manage')
  @ApiOperation({ summary: 'Ativa ou troca a tag do veículo (vai para os leitores)' })
  @ZodResponse(HttpStatus.OK, vehicleSchema)
  activateTag(
    @ZodParam('id', idParam) id: string,
    @ZodBody(vehicleTagInputSchema) body: z.output<typeof vehicleTagInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<Vehicle> {
    return this.vehicles.activateTag(id, body, grant);
  }

  @Delete(':id/tag')
  @RequirePermission('vehicles:manage')
  @ApiOperation({ summary: 'Desativa a tag do veículo (sai dos leitores)' })
  @ZodResponse(HttpStatus.OK, vehicleSchema)
  removeTag(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<Vehicle> {
    return this.vehicles.removeTag(id, grant);
  }
}
