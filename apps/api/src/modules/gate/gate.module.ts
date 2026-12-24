import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FilesModule } from '../files/files.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AccessEventsService } from './application/access-events.service';
import { AgentGateway } from './application/agent-gateway';
import { CameraSync } from './application/camera-sync';
import { CamerasService } from './application/cameras.service';
import { EnrollmentService } from './application/enrollment.service';
import { GateAgentsService } from './application/gate-agents.service';
import { GateChanges } from './application/gate-changes';
import { GateDevicesService } from './application/gate-devices.service';
import { GateFeaturesService } from './application/gate-features.service';
import { GateSecrets } from './application/gate-secrets';
import { GateStateService } from './application/gate-state.service';
import { MediaServer } from './application/media-server';
import { ResidencesService } from './application/residences.service';
import { ResidentAccountsService } from './application/resident-accounts.service';
import { ResidentsService } from './application/residents.service';
import { AccessSnapshotCleanup } from './application/snapshot-cleanup';
import { VehiclesService } from './application/vehicles.service';
import { VisitorFaceCleanup } from './application/visitor-cleanup';
import { VisitorsService } from './application/visitors.service';
import { CamerasController, MediaAuthController } from './http/cameras.controllers';
import {
  AccessEventsController,
  AccessPointsController,
  GateAgentsController,
} from './http/devices.controllers';
import {
  AgentFacesController,
  PublicEnrollmentController,
  ResidentAccountController,
  ResidentFaceController,
} from './http/enrollment.controllers';
import {
  GateUnitsController,
  ResidencesController,
  ResidentsController,
  UnitGateFeaturesController,
} from './http/gate.controllers';
import { VehiclesController } from './http/vehicles.controllers';
import { VisitorsController } from './http/visitors.controllers';

/**
 * Portaria (ADR 0025 a 0029): funções por condomínio (posto), unidades residenciais, pessoas,
 * cadastro facial por link, agentes locais, leitores, eventos de acesso, câmeras, visitantes e veículos.
 */
@Module({
  imports: [FilesModule, NotificationsModule, AuthModule],
  controllers: [
    GateUnitsController,
    UnitGateFeaturesController,
    ResidencesController,
    ResidentsController,
    ResidentFaceController,
    ResidentAccountController,
    PublicEnrollmentController,
    AgentFacesController,
    GateAgentsController,
    AccessPointsController,
    AccessEventsController,
    CamerasController,
    MediaAuthController,
    VisitorsController,
    VehiclesController,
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
    MediaServer,
    CameraSync,
    CamerasService,
    VisitorsService,
    VisitorFaceCleanup,
    AccessSnapshotCleanup,
    VehiclesService,
    ResidentAccountsService,
  ],
  exports: [GateFeaturesService],
})
export class GateModule {}
