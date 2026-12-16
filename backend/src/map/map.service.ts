import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AnalyticsService } from '../analytics/analytics.module.js';
import {
  passportChildRanks,
  passportGenreLimit,
  passportStats,
} from '../analytics/territory-passport.js';
import type { PassportStatsRow } from '../analytics/territory-passport.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AreaKind,
  AreaReference,
  AreaResponse,
  AreasQuery,
  AreasResponse,
  ArtistGeographyResponse,
  CountsQuery,
  CountsResponse,
  GenresResponse,
  LinkKind,
  PageQuery,
} from './map.dto.js';
import { pagination, positiveInt32 } from './pagination.js';
import { passportChildrenDefaultLimit } from './passport.dto.js';
import type {
  PassportChildrenQuery,
  PassportChildrenResponse,
  PassportQuery,
  PassportResponse,
} from './passport.dto.js';

const areaSelect = {
  id: true,
  kind: true,
  mapId: true,
  name: true,
  latitude: true,
  longitude: true,
  country: { select: { mapId: true } },
  region: { select: { mapId: true } },
} satisfies Prisma.GeoAreaSelect;

type Area = Prisma.GeoAreaGetPayload<{ select: typeof areaSelect }>;

function areaKey(kind: AreaKind, mapId: string) {
  return { kind_mapId: { kind: kind.toUpperCase(), mapId } };
}

function childrenOf(kind: 'country' | 'region', areaId: number) {
  return kind === 'country'
    ? { countryId: areaId, regionId: null }
    : { regionId: areaId };
}

function areaResponse(area: Area): AreaResponse {
  const kind = area.kind.toLowerCase() as AreaKind;
  const countryCode = area.country?.mapId ?? area.mapId;
  const parent: AreaReference | null = area.region
    ? { kind: 'region', id: area.region.mapId }
    : area.country
      ? { kind: 'country', id: area.country.mapId }
      : null;
  return {
    id: area.mapId,
    name: area.name,
    kind,
    countryCode,
    ...(area.region && { regionId: area.region.mapId }),
    parent,
    coordinates:
      area.longitude === null || area.latitude === null
        ? null
        : [area.longitude, area.latitude],
  };
}

@Injectable()
export class MapService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly analytics: AnalyticsService,
  ) {}

  private async areaId(
    kind: AreaKind,
    mapId: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<number> {
    const area = await db.geoArea.findUnique({
      where: areaKey(kind, mapId),
      select: { id: true },
    });
    if (!area) throw new NotFoundException('Territory not found');
    return area.id;
  }

  private async validateGenres(
    genreIds: string[],
    db: Prisma.TransactionClient = this.prisma,
  ) {
    if (!genreIds.length) return;
    const knownGenres = await db.genre.count({
      where: { code: { in: genreIds } },
    });
    if (knownGenres !== genreIds.length)
      throw new BadRequestException('Unknown genre ID');
  }

  private async areaPage(
    query: PageQuery,
    where: Prisma.GeoAreaWhereInput,
    ...scope: unknown[]
  ): Promise<AreasResponse> {
    const page = pagination(query, ...scope);
    const rows = await this.prisma.geoArea.findMany({
      where: { ...where, id: { gt: page.after } },
      orderBy: { id: 'asc' },
      take: page.take,
      select: areaSelect,
    });
    const result = page.finish(rows);
    return { ...result, items: result.items.map(areaResponse) };
  }

  areas(query: AreasQuery): Promise<AreasResponse> {
    return this.areaPage(
      query,
      { kind: query.kind.toUpperCase() },
      'areas',
      query.kind,
    );
  }

  async children(
    { kind, id }: AreaReference,
    query: PageQuery,
  ): Promise<AreasResponse> {
    const areaId = await this.areaId(kind, id);
    const scope = ['children', kind, id];
    if (kind === 'city') {
      pagination(query, ...scope);
      return { items: [], nextCursor: null };
    }
    return this.areaPage(query, childrenOf(kind, areaId), ...scope);
  }

  passport(
    { kind, id }: AreaReference,
    { sourceCode, platform, metricCode }: PassportQuery,
  ): Promise<PassportResponse> {
    const metric =
      sourceCode && platform && metricCode
        ? { sourceCode, platform, metricCode }
        : undefined;
    return this.prisma.$transaction(
      async (tx) => {
        const area = await tx.geoArea.findUnique({
          where: areaKey(kind, id),
          select: areaSelect,
        });
        if (!area) throw new NotFoundException('Territory not found');

        const rows = await tx.$queryRaw<PassportStatsRow[]>(
          passportStats(area.id, metric),
        );
        const summary = rows[0];
        const artistCount = Number(summary.artistCount) || null;
        const taggedArtistCount = Number(summary.taggedArtistCount);
        const popularArtists = rows.flatMap((row) =>
          row.popularId === null
            ? []
            : [
                {
                  id: String(row.popularId),
                  name: row.popularName,
                  kind: row.popularKind,
                  value: row.popularValue.toString(),
                  measuredAt: row.measuredAt?.toISOString() ?? null,
                  observedAt: row.observedAt.toISOString(),
                },
              ],
        );

        return {
          area: areaResponse(area),
          artistCount,
          artistTypes:
            artistCount === null
              ? null
              : {
                  group: Number(summary.groupCount),
                  person: Number(summary.personCount),
                  unknown: Number(summary.unknownCount),
                },
          genres:
            artistCount === null
              ? null
              : {
                  taggedArtistCount,
                  coverageRatio: taggedArtistCount / artistCount,
                  items: summary.genres.slice(0, passportGenreLimit),
                  hasMore: summary.genres.length > passportGenreLimit,
                },
          popularArtists:
            metric && popularArtists.length
              ? { metric, items: popularArtists }
              : null,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  passportChildren(
    { kind, id }: AreaReference,
    query: PassportChildrenQuery,
  ): Promise<PassportChildrenResponse> {
    const limit = Number(query.limit ?? passportChildrenDefaultLimit);
    const genreIds = [...new Set(query.genreIds)];
    return this.prisma.$transaction(
      async (tx) => {
        const areaId = await this.areaId(kind, id, tx);
        await this.validateGenres(genreIds, tx);
        const empty = { childrenCount: 0, items: [], hasMore: false };
        if (kind === 'city') return empty;

        const children = await tx.geoArea.findMany({
          where: childrenOf(kind, areaId),
          select: { id: true },
        });
        if (!children.length) return empty;

        const ranks = await tx.$queryRaw<
          { id: number; count: bigint | null }[]
        >(
          passportChildRanks(
            children.map((child) => child.id),
            genreIds,
            limit,
          ),
        );
        const top = ranks.slice(0, limit);
        const areas = await tx.geoArea.findMany({
          where: { id: { in: top.map((child) => child.id) } },
          select: areaSelect,
        });
        const byId = new Map(areas.map((area) => [area.id, area]));
        return {
          childrenCount: children.length,
          items: top.map(({ id, count }) => {
            const area = byId.get(id);
            if (!area)
              throw new Error('Ranked territory is missing from the snapshot');
            return {
              area: areaResponse(area),
              artistCount: count === null ? null : Number(count),
            };
          }),
          hasMore: ranks.length > limit,
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  async counts(query: CountsQuery): Promise<CountsResponse> {
    const genreIds = [...new Set(query.genreIds)].sort();
    const artistKinds = [...new Set(query.artistKinds)].sort();
    const page = pagination(
      query,
      'counts',
      query.kind,
      query.parentKind,
      query.parentId,
      genreIds,
      artistKinds,
    );
    const where: Prisma.GeoAreaWhereInput = {
      kind: query.kind.toUpperCase(),
      id: { gt: page.after },
    };
    if (query.parentKind && query.parentId !== undefined) {
      const parentId = await this.areaId(query.parentKind, query.parentId);
      if (query.parentKind === 'country' && query.kind !== 'country') {
        where.countryId = parentId;
      } else if (query.parentKind === 'region' && query.kind === 'city') {
        where.regionId = parentId;
      } else {
        throw new BadRequestException(
          'The requested level is not below the parent level',
        );
      }
    }
    await this.validateGenres(genreIds);

    const rows = await this.prisma.geoArea.findMany({
      where,
      orderBy: { id: 'asc' },
      take: page.take,
      select: { id: true, mapId: true },
    });
    const { items, nextCursor } = page.finish(rows);
    const counts = await this.analytics.countArtists(
      items.map(({ id }) => id),
      { genreIds, artistKinds },
    );
    return {
      items: items.map(({ id, mapId }) => ({
        kind: query.kind,
        id: mapId,
        // No importer currently verifies coverage for this metric and filter set.
        count: counts.get(id) ?? null,
      })),
      nextCursor,
    };
  }

  async artistGeography(artistId: string): Promise<ArtistGeographyResponse> {
    const artist = await this.prisma.artist.findUnique({
      where: { id: positiveInt32(artistId) },
      select: {
        geography: {
          distinct: ['areaId', 'kind'],
          orderBy: [{ areaId: 'asc' }, { kind: 'asc' }],
          select: { kind: true, area: { select: areaSelect } },
        },
      },
    });
    if (!artist) throw new NotFoundException('Artist not found');
    return {
      artistId,
      links: artist.geography.map(({ kind, area }) => ({
        type: kind as LinkKind,
        area: areaResponse(area),
      })),
    };
  }

  async genres(query: PageQuery): Promise<GenresResponse> {
    const page = pagination(query, 'genres');
    const rows = await this.prisma.genre.findMany({
      where: { id: { gt: page.after } },
      orderBy: { id: 'asc' },
      take: page.take,
      select: { id: true, code: true, name: true },
    });
    const { items, nextCursor } = page.finish(rows);
    return {
      items: items.map(({ code, name }) => ({ id: code, name })),
      nextCursor,
    };
  }
}
