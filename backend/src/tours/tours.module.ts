import { Module } from '@nestjs/common';
import { AnalyticsModule } from '../analytics/analytics.module.js';
import { PrismaModule } from '../prisma/prisma.module.js';
import { ToursController } from './tours.controller.js';
import { ToursService } from './tours.service.js';

@Module({
  imports: [PrismaModule, AnalyticsModule],
  controllers: [ToursController],
  providers: [ToursService],
})
export class ToursModule {}
