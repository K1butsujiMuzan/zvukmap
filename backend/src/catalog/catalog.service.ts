import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { nameKey } from '../common/name-key.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { catalogCards } from './catalog-cards.js';
import { catalogPagination } from './catalog-pagination.js';
import {
  artistNameSearchProbe,
  artistsByName,
  artistsBySearch,
  artistsWithoutPopularity,
  artistsWithPopularity,
} from './catalog-sql.js';
import type {
  ArtistRow,
  CatalogFilters,
  PopularityMetric,
} from './catalog-sql.js';
import type { CatalogQuery, CatalogResponse } from './catalog.dto.js';

function popularityMetric(query: CatalogQuery): PopularityMetric | undefined {
  const { sourceCode, platform, metricCode, minPopularity } = query;
  if (query.sort === 'popularity' || minPopularity !== undefined) {
    if (
      sourceCode === undefined ||
      platform === undefined ||
      metricCode === undefined
    ) {
      throw new BadRequestException(
        'Specify sourceCode, platform and metricCode',
      );
    }
    return { sourceCode, platform, metricCode };
  }
  if (
    sourceCode !== undefined ||
    platform !== undefined ||
    metricCode !== undefined
  )
    throw new BadRequestException(
      'A metric requires popularity sorting or a minimum',
    );
  return undefined;
}

async function catalogArea(
  tx: Prisma.TransactionClient,
  { countryCode, regionId, cityId }: CatalogQuery,
): Promise<CatalogFilters['area']> {
  const lookups = [
    { kind: 'COUNTRY', mapId: countryCode },
    { kind: 'REGION', mapId: regionId },
    { kind: 'CITY', mapId: cityId },
  ].flatMap(({ kind, mapId }) =>
    mapId === undefined ? [] : [{ kind, mapId }],
  );
  if (!lookups.length) return undefined;
  const areas = await tx.geoArea.findMany({
    where: { OR: lookups },
    select: { id: true, kind: true, countryId: true, regionId: true },
  });
  if (areas.length !== lookups.length)
    throw new NotFoundException('Territory not found');
  const country = areas.find((area) => area.kind === 'COUNTRY');
  const region = areas.find((area) => area.kind === 'REGION');
  const city = areas.find((area) => area.kind === 'CITY');
  if (
    (country && region && region.countryId !== country.id) ||
    (country && city && city.countryId !== country.id) ||
    (region && city && city.regionId !== region.id)
  ) {
    throw new BadRequestException(
      'Territories do not share the requested hierarchy',
    );
  }
  return city ?? region ?? country;
}

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: CatalogQuery): Promise<CatalogResponse> {
    const search = query.q === undefined ? undefined : nameKey(query.q);
    const genreIds = [...new Set(query.genreIds)].sort();
    const artistKinds = [...new Set(query.artistKinds)].sort();
    const sort = query.sort ?? 'name';
    const metric = popularityMetric(query);
    const minimum =
      query.minPopularity === undefined
        ? undefined
        : new Prisma.Decimal(query.minPopularity).toFixed();
    const { after, take, finish } = catalogPagination(query, sort, [
      search,
      query.countryCode,
      query.regionId,
      query.cityId,
      genreIds,
      artistKinds,
      metric,
      minimum,
    ]);

    return this.prisma.$transaction(
      async (tx) => {
        const area = await catalogArea(tx, query);
        if (genreIds.length > 0) {
          const knownGenres = await tx.genre.count({
            where: { code: { in: genreIds } },
          });
          if (knownGenres !== genreIds.length)
            throw new BadRequestException('Unknown genre ID');
        }

        if (metric) {
          const observation = await tx.artistPopularity.findFirst({
            where: metric,
            select: { artistId: true },
          });
          if (!observation)
            throw new BadRequestException(
              'Popularity metric has no local observations',
            );
        }

        const filters = { search, area, genreIds, artistKinds };
        let rows: ArtistRow[];
        if (sort === 'popularity' && metric) {
          rows =
            after?.key === null
              ? []
              : await tx.$queryRaw<ArtistRow[]>(
                  artistsWithPopularity(filters, metric, minimum, after, take),
                );
          if (minimum === undefined && rows.length < take) {
            // Once the cursor is in the unknown segment, stay there.
            const afterId = after?.key === null ? after.id : 0;
            rows.push(
              ...(await tx.$queryRaw<ArtistRow[]>(
                artistsWithoutPopularity(
                  filters,
                  metric,
                  afterId,
                  take - rows.length,
                ),
              )),
            );
          }
        } else if (search !== undefined && area?.kind !== 'CITY' && !metric) {
          rows = await tx.$queryRaw<ArtistRow[]>(
            artistNameSearchProbe(search, filters, after, take),
          );
          if (rows.length < take) {
            rows = await tx.$queryRaw<ArtistRow[]>(
              artistsBySearch(search, filters, after, take),
            );
          }
        } else {
          rows = await tx.$queryRaw<ArtistRow[]>(
            artistsByName(filters, after, take, metric, minimum),
          );
        }
        const { items, nextCursor } = finish(rows);
        return { items: await catalogCards(tx, items), nextCursor };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
