import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AccessEventsService } from './application/access-events.service';
import { AgentGateway } from './application/agent-gateway';
import { EnrollmentService } from './application/enrollment.service';
import { GateAgentsService } from './application/gate-agents.service';
import { GateChanges } from './application/gate-changes';
import { GateDevicesService } from './application/gate-devices.service';
import { GateFeaturesService } from './application/gate-features.service';
import { GateSecrets } from './application/gate-secrets';
import { GateStateService } from './application/gate-state.service';
import { ResidencesService } from './application/residences.service';
import { ResidentsService } from './application/residents.service';
import {
  AccessEventsController,
  AccessPointsController,
  GateAgentsController,
} from './http/devices.controllers';
import {
  AgentFacesController,
  PublicEnrollmentController,
  ResidentFaceController,
} from './http/enrollment.controllers';
import {
  GateUnitsController,
  ResidencesController,
  ResidentsController,
  UnitGateFeaturesController,
} from './http/gate.controllers';

/**
 * Portaria (ADR 0025 e 0026): funções por condomínio (posto), unidades residenciais, pessoas,
 * cadastro facial por link, agentes locais, leitores e eventos de acesso.
 */
@Module({
  imports: [FilesModule, NotificationsModule],
  controllers: [
    GateUnitsController,
    UnitGateFeaturesController,
    ResidencesController,
    ResidentsController,
    ResidentFaceController,
    PublicEnrollmentController,
    AgentFacesController,
    GateAgentsController,
    AccessPointsController,
    AccessEventsController,
  ],
  providers: [
    GateChanges,
    GateSecrets,
    GateFeaturesService,
    ResidencesService,
    ResidentsService,
    GateAgentsService,
    GateStateService,
    AccessEventsService,
    AgentGateway,
    GateDevicesService,
    EnrollmentService,
  ],
  exports: [GateFeaturesService],
})
export class GateModule {}
