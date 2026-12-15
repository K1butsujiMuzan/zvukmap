import { Injectable, Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { territoryArtistCounts } from './territory-artists.js';

@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async countArtists(
    areaIds: readonly number[],
    filters: Parameters<typeof territoryArtistCounts>[1],
  ): Promise<Map<number, number>> {
    if (!areaIds.length) return new Map();
    const counts = await this.prisma.$queryRaw<
      { areaId: number; count: bigint }[]
    >(territoryArtistCounts(areaIds, filters));
    return new Map(counts.map(({ areaId, count }) => [areaId, Number(count)]));
  }
}

@Module({
  imports: [PrismaModule],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
