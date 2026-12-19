import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { MapController } from './map.controller.js';
import { MapService } from './map.service.js';

@Module({
  imports: [PrismaModule, AnalyticsModule],
  controllers: [MapController],
  providers: [MapService],
})
export class MapModule {}
