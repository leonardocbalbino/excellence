import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { PlatformService } from './application/platform.service';
import { PlatformController } from './http/platform.controller';

/** Administração da plataforma: empresas clientes e suporte (ADR 0030). */
@Module({
  imports: [AuthModule],
  controllers: [PlatformController],
  providers: [PlatformService],
})
export class PlatformModule {}
