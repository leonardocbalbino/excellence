import { Module } from '@nestjs/common';
import { GateFeaturesService } from './application/gate-features.service';
import { ResidencesService } from './application/residences.service';
import { ResidentsService } from './application/residents.service';
import {
  GateUnitsController,
  ResidencesController,
  ResidentsController,
  UnitGateFeaturesController,
} from './http/gate.controllers';

/**
 * Portaria (ADR 0025), fase 1: funções por condomínio (posto), unidades residenciais e
 * pessoas do condomínio. Equipamentos, cadastro facial por link e câmeras vêm nas fases
 * seguintes, no mesmo módulo.
 */
@Module({
  controllers: [
    GateUnitsController,
    UnitGateFeaturesController,
    ResidencesController,
    ResidentsController,
  ],
  providers: [GateFeaturesService, ResidencesService, ResidentsService],
  exports: [GateFeaturesService],
})
export class GateModule {}
