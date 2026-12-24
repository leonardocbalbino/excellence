import { Controller, Delete, Get, HttpCode, HttpStatus, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AccessEvent,
  accessEventListQuerySchema,
  accessEventSchema,
  type AccessPoint,
  accessPointInputSchema,
  accessPointSchema,
  type GateAgent,
  gateAgentInputSchema,
  gateAgentSchema,
  type GateAgentToken,
  gateAgentTokenSchema,
} from '@excellence/shared';
import { z } from 'zod';
import { ZodBody, ZodParam, ZodQuery, ZodResponse } from '../../../common/openapi/zod-openapi';
import {
  Access,
  type AccessGrant,
  RequirePermission,
} from '../../access-control/http/access.decorators';
import { AccessEventsService } from '../application/access-events.service';
import { GateDevicesService } from '../application/gate-devices.service';

const idParam = z.uuid();

@ApiTags('gate')
@ApiBearerAuth()
@Controller()
export class GateAgentsController {
  constructor(private readonly devices: GateDevicesService) {}

  @Get('units/:unitId/gate-agents')
  @RequirePermission('gate_devices:manage')
  @ZodResponse(HttpStatus.OK, z.array(gateAgentSchema))
  list(
    @ZodParam('unitId', idParam) unitId: string,
    @Access() grant: AccessGrant,
  ): Promise<GateAgent[]> {
    return this.devices.agents(unitId, grant);
  }

  @Post('units/:unitId/gate-agents')
  @RequirePermission('gate_devices:manage')
  @ApiOperation({ summary: 'Cadastra o agente do condomínio; o token só aparece nesta resposta' })
  @ZodResponse(HttpStatus.CREATED, gateAgentTokenSchema)
  create(
    @ZodParam('unitId', idParam) unitId: string,
    @ZodBody(gateAgentInputSchema) body: z.output<typeof gateAgentInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<GateAgentToken> {
    return this.devices.createAgent(unitId, body.name, grant);
  }

  @Put('gate-agents/:id')
  @RequirePermission('gate_devices:manage')
  @ZodResponse(HttpStatus.OK, gateAgentSchema)
  update(
    @ZodParam('id', idParam) id: string,
    @ZodBody(gateAgentInputSchema) body: z.output<typeof gateAgentInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<GateAgent> {
    return this.devices.updateAgent(id, body.name, grant);
  }

  @Post('gate-agents/:id/token')
  @RequirePermission('gate_devices:manage')
  @ApiOperation({ summary: 'Gera um token novo; o anterior deixa de valer na hora' })
  @ZodResponse(HttpStatus.CREATED, gateAgentTokenSchema)
  rotate(
    @ZodParam('id', idParam) id: string,
    @Access() grant: AccessGrant,
  ): Promise<GateAgentToken> {
    return this.devices.rotateToken(id, grant);
  }

  @Delete('gate-agents/:id')
  @RequirePermission('gate_devices:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<void> {
    return this.devices.removeAgent(id, grant);
  }
}

@ApiTags('gate')
@ApiBearerAuth()
@Controller()
export class AccessPointsController {
  constructor(private readonly devices: GateDevicesService) {}

  @Get('units/:unitId/access-points')
  @RequirePermission('gate:read')
  @ZodResponse(HttpStatus.OK, z.array(accessPointSchema))
  list(
    @ZodParam('unitId', idParam) unitId: string,
    @Access() grant: AccessGrant,
  ): Promise<AccessPoint[]> {
    return this.devices.accessPoints(unitId, grant);
  }

  @Post('units/:unitId/access-points')
  @RequirePermission('gate_devices:manage')
  @ZodResponse(HttpStatus.CREATED, accessPointSchema)
  create(
    @ZodParam('unitId', idParam) unitId: string,
    @ZodBody(accessPointInputSchema) body: z.output<typeof accessPointInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<AccessPoint> {
    return this.devices.saveAccessPoint(null, unitId, body, grant);
  }

  @Put('access-points/:id')
  @RequirePermission('gate_devices:manage')
  @ZodResponse(HttpStatus.OK, accessPointSchema)
  update(
    @ZodParam('id', idParam) id: string,
    @ZodBody(accessPointInputSchema) body: z.output<typeof accessPointInputSchema>,
    @Access() grant: AccessGrant,
  ): Promise<AccessPoint> {
    return this.devices.saveAccessPoint(id, null, body, grant);
  }

  @Delete('access-points/:id')
  @RequirePermission('gate_devices:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<void> {
    return this.devices.removeAccessPoint(id, grant);
  }

  @Post('access-points/:id/resync')
  @RequirePermission('gate_devices:manage')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Regrava todas as pessoas no leitor' })
  resync(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<void> {
    return this.devices.resync(id, grant);
  }

  @Post('access-points/:id/open')
  @RequirePermission('gate:open')
  @ApiOperation({ summary: 'Abre a porta ou o portão pela portaria remota' })
  @ZodResponse(HttpStatus.CREATED, accessEventSchema)
  open(@ZodParam('id', idParam) id: string, @Access() grant: AccessGrant): Promise<AccessEvent> {
    return this.devices.open(id, grant);
  }
}

@ApiTags('gate')
@ApiBearerAuth()
@Controller('access-events')
export class AccessEventsController {
  constructor(private readonly events: AccessEventsService) {}

  @Get()
  @RequirePermission('gate:read')
  @ZodResponse(HttpStatus.OK, z.array(accessEventSchema))
  list(
    @ZodQuery(accessEventListQuerySchema) query: z.output<typeof accessEventListQuerySchema>,
    @Access() grant: AccessGrant,
  ): Promise<AccessEvent[]> {
    return this.events.list(query, grant);
  }
}
