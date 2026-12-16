import { HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { territorySummaries } from '../analytics/analytics.sql.js';
import type { TerritorySummaryRow } from '../analytics/analytics.sql.js';
import { AnalyticsService } from '../analytics/analytics.service.js';
import {
  passportGenreLimit,
  passportSummary,
} from '../analytics/territory-passport.js';
import { catalogPagination } from '../catalog/catalog-pagination.js';
import {
  countPresence,
  readPresencePage,
} from '../catalog/catalog-presence.js';
import type { ResourceFilters } from '../catalog/catalog-presence.js';
import { nameKey } from '../common/name-key.js';
import { areaResponse, areaSelect } from '../map/area-response.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { partnerCards, partnerCount, partnerPage } from './partners.js';
import type { PartnerRow } from './partners.js';
import { partnerPageDefault } from './tours.dto.js';
import type {
  PartnerQuery,
  TourPartnersResponse,
  TourPreviewResponse,
} from './tours.dto.js';

const readSnapshot = { isolationLevel: 'RepeatableRead' } as const;

@Injectable()
export class ToursService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
  ) {}

  preview(cityIds: string[]): Promise<TourPreviewResponse> {
    const uniqueIds = [...new Set(cityIds)];
    return this.prisma.$transaction(async (tx) => {
      const cities = await tx.geoArea.findMany({
        where: { kind: 'CITY', mapId: { in: uniqueIds } },
        select: areaSelect,
      });
      const byMapId = new Map(cities.map((city) => [city.mapId, city]));
      if (cities.length !== uniqueIds.length) {
        const missing = uniqueIds.filter((id) => !byMapId.has(id));
        throw new NotFoundException({
          statusCode: HttpStatus.NOT_FOUND,
          message: 'City not found',
          error: 'Not Found',
          cityIds: missing,
        });
      }
      const rows = await tx.$queryRaw<TerritorySummaryRow[]>(
        territorySummaries(
          cities.map(({ id }) => id),
          passportGenreLimit + 1,
        ),
      );
      const byId = new Map(rows.map((row) => [row.areaId, row]));
      return {
        geometryType: 'ordered-stops',
        stops: cityIds.map((id) => {
          const city = byMapId.get(id);
          const summary = city && byId.get(city.id);
          if (!city || !summary)
            throw new Error('Tour stop is missing from the snapshot');
          return { area: areaResponse(city), ...passportSummary(summary) };
        }),
      };
    }, readSnapshot);
  }

  partners(cityId: string, query: PartnerQuery): Promise<TourPartnersResponse> {
    const search = query.q === undefined ? undefined : nameKey(query.q);
    const genreIds = [...new Set(query.genreIds)].sort();
    const artistKinds = [...new Set(query.artistKinds)].sort();
    const resources: ResourceFilters =
      query.hasContacts === undefined
        ? []
        : [['CONTACT', query.hasContacts === 'true']];
    const filters = { search, genreIds, artistKinds, resources };
    const page = catalogPagination(
      {
        cursor: query.cursor,
        limit: query.limit ?? String(partnerPageDefault),
      },
      'cityConnection',
      [
        cityId,
        search,
        genreIds,
        artistKinds,
        ...(resources.length ? [resources] : []),
      ],
    );
    return this.prisma.$transaction(async (tx) => {
      const city = await tx.geoArea.findUnique({
        where: { kind_mapId: { kind: 'CITY', mapId: cityId } },
        select: { id: true },
      });
      if (!city) throw new NotFoundException('City not found');
      await this.analytics.validateGenres(genreIds, tx);
      const rows = await readPresencePage(
        tx,
        resources,
        page.after,
        page.take,
        (after, take) =>
          tx.$queryRaw<PartnerRow[]>(
            partnerPage(city.id, filters, after, take),
          ),
      );
      const { items, nextCursor } = page.finish(rows);
      const cards = await partnerCards(tx, items);
      const total =
        query.includeTotal === 'true'
          ? await countPresence(
              tx,
              partnerCount(city.id, filters),
              resources,
              true,
            )
          : undefined;
      return {
        items: cards,
        nextCursor,
        ...(total === undefined ? {} : { totalCount: total }),
      };
    }, readSnapshot);
  }
}
