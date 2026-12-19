import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AggregateCache } from './aggregate-cache.js';
import { rankingDefaultLimit } from './analytics.dto.js';
import type {
  CompareQuery,
  CompareResponse,
  OverviewQuery,
  OverviewResponse,
  RankingsQuery,
  RankingsResponse,
} from './analytics.dto.js';
import {
  comparisonStats,
  overviewStats,
  rankingStats,
} from './analytics.sql.js';
import type {
  ComparisonRow,
  OverviewRow,
  RankingRow,
} from './analytics.sql.js';
import { territoryArtistCounts } from './territory-artists.js';
import type { TerritoryArtistFilters } from './territory-artists.js';

const readSnapshot = { isolationLevel: 'RepeatableRead' } as const;

function canonicalValues<T extends string>(values?: readonly T[]): T[] {
  return [...new Set(values)].sort();
}

function artistTypes(
  row: Pick<OverviewRow, 'groupCount' | 'personCount' | 'unknownCount'>,
) {
  return {
    group: Number(row.groupCount),
    person: Number(row.personCount),
    unknown: Number(row.unknownCount),
  };
}

function genreCoverage(
  row: Pick<OverviewRow, 'taggedArtistCount' | 'distinctGenreCount'>,
  artistCount: number,
) {
  const taggedArtistCount = Number(row.taggedArtistCount);
  return {
    taggedArtistCount,
    distinctGenreCount: Number(row.distinctGenreCount),
    coverageRatio: taggedArtistCount / artistCount,
  };
}

@Injectable()
export class AnalyticsService {
  private readonly overviews = new AggregateCache<OverviewResponse>(1);
  private readonly ranks = new AggregateCache<RankingsResponse>(48);
  private readonly comparisons = new AggregateCache<CompareResponse>(16);

  constructor(private readonly prisma: PrismaService) {}

  async countArtists(
    areaIds: readonly number[],
    filters: TerritoryArtistFilters,
  ): Promise<Map<number, number>> {
    if (!areaIds.length) return new Map();
    const counts = await this.prisma.$queryRaw<
      { areaId: number; count: bigint }[]
    >(territoryArtistCounts(areaIds, filters));
    return new Map(counts.map(({ areaId, count }) => [areaId, Number(count)]));
  }

  async validateGenres(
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

  overview(query: OverviewQuery): Promise<OverviewResponse> {
    const { areaKind, areaId } = query;
    const area =
      areaKind && areaId ? { kind: areaKind, mapId: areaId } : undefined;
    const genreIds = canonicalValues(query.genreIds);
    const artistKinds = canonicalValues(query.artistKinds);
    const summaryGenreIds = canonicalValues(query.summaryGenreIds);
    const includeGenreGeography = query.includeGenreGeography === 'true';
    const key = JSON.stringify([
      areaKind,
      areaId,
      genreIds,
      artistKinds,
      summaryGenreIds,
      includeGenreGeography,
    ]);

    return this.overviews.get(key, async () => {
      await this.validateGenres(
        canonicalValues([...genreIds, ...summaryGenreIds]),
      );
      const [row] = await this.prisma.$queryRaw<OverviewRow[]>(
        overviewStats({
          area,
          filters: { genreIds, artistKinds },
          summaryGenreIds,
          includeGenreGeography,
        }),
      );
      if (area && !row.areaFound)
        throw new NotFoundException(
          'Territory not found at the requested level',
        );
      const artistCount = Number(row.artistCount);
      if (!artistCount)
        return {
          artistCount: area ? null : 0,
          artistTypes: null,
          geography: null,
          genres: null,
        };
      const withConfirmedGeography = Number(row.withGeography);
      return {
        artistCount,
        artistTypes: artistTypes(row),
        geography: {
          withConfirmedGeography,
          withoutConfirmedGeography: artistCount - withConfirmedGeography,
          countries: Number(row.countries),
          regions: Number(row.regions),
          cities: Number(row.cities),
        },
        genres: {
          ...genreCoverage(row, artistCount),
          items: row.genres.map((genre) => ({
            ...genre,
            artistShare: genre.artistCount / artistCount,
          })),
        },
      };
    });
  }

  rankings(query: RankingsQuery): Promise<RankingsResponse> {
    const { kind, parentKind, parentId, metric = 'artists' } = query;
    const limit = Number(query.limit ?? rankingDefaultLimit);
    if (parentKind && (kind === 'country' || parentKind === kind))
      throw new BadRequestException(
        'The requested level is not below the parent level',
      );

    const genreIds = canonicalValues(query.genreIds);
    const artistKinds = canonicalValues(query.artistKinds);
    const filters = { genreIds, artistKinds };
    const load = async (
      db: Prisma.TransactionClient,
    ): Promise<RankingsResponse> => {
      await this.validateGenres(genreIds, db);
      let parent: { kind: 'country' | 'region'; id: number } | undefined;
      if (parentKind && parentId !== undefined) {
        const area = await db.geoArea.findUnique({
          where: {
            kind_mapId: { kind: parentKind.toUpperCase(), mapId: parentId },
          },
          select: { id: true },
        });
        if (!area) throw new NotFoundException('Parent territory not found');
        parent = { kind: parentKind, id: area.id };
      }

      const rows = await db.$queryRaw<RankingRow[]>(
        rankingStats(
          { kind: kind.toUpperCase(), parent },
          filters,
          metric,
          limit,
        ),
      );
      return {
        kind,
        metric,
        hasMore: rows.length > limit,
        items: rows.slice(0, limit).map((row) => {
          const artistCount = Number(row.artistCount);
          return {
            area: { id: row.id, name: row.name },
            artistCount,
            genres:
              metric === 'genres' ? genreCoverage(row, artistCount) : null,
          };
        }),
      };
    };
    return this.ranks.get(
      JSON.stringify([
        kind,
        parentKind,
        parentId,
        metric,
        limit,
        genreIds,
        artistKinds,
      ]),
      () =>
        parentKind || genreIds.length
          ? this.prisma.$transaction(load, readSnapshot)
          : load(this.prisma),
    );
  }

  compare({
    kind,
    ids,
    genreIds: genres,
    artistKinds: kinds,
  }: CompareQuery): Promise<CompareResponse> {
    const genreIds = canonicalValues(genres);
    const artistKinds = canonicalValues(kinds);
    const key = JSON.stringify([kind, ids, genreIds, artistKinds]);
    return this.comparisons.get(key, async () => {
      await this.validateGenres(genreIds);
      const rows = await this.prisma.$queryRaw<ComparisonRow[]>(
        comparisonStats(kind.toUpperCase(), ids, { genreIds, artistKinds }),
      );
      if (rows.length !== ids.length)
        throw new NotFoundException(
          'Territory not found at the requested level',
        );

      const rowsById = new Map(rows.map((row) => [row.id, row]));
      return {
        kind,
        genreAxis: rows[0].series.map(({ id, name }) => ({ id, name })),
        items: ids.map((id) => {
          const row = rowsById.get(id);
          if (!row)
            throw new Error('Compared territory is missing from the snapshot');
          const count = Number(row.artistCount);
          const types = count ? artistTypes(row) : null;
          return {
            area: { id, name: row.name },
            artistCount: count || null,
            artistTypes: types,
            artistTypeShares: types && {
              group: types.group / count,
              person: types.person / count,
              unknown: types.unknown / count,
            },
            genres: count
              ? { ...genreCoverage(row, count), items: row.genres }
              : null,
            genreSeries: row.series.map(({ artistCount }) => ({
              artistCount: count ? artistCount : null,
              artistShare: count ? artistCount / count : null,
            })),
          };
        }),
      };
    });
  }
}
