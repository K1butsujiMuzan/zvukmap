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
import type { CatalogPosition } from './catalog-pagination.js';
import { activeCatalogOrder, artistsByPriority } from './catalog-priority.js';
import { countPresence, readPresencePage } from './catalog-presence.js';
import type { ResourceFilters } from './catalog-presence.js';
import {
  artistNameSearchProbe,
  artistsByName,
  artistsBySearch,
  artistsWithoutPopularity,
  artistsWithPopularity,
  catalogCount,
} from './catalog-sql.js';
import type {
  ArtistRow,
  CatalogFilters,
  PopularityMetric,
} from './catalog-sql.js';
import type {
  CatalogQuery,
  CatalogResponse,
  CatalogSort,
} from './catalog.dto.js';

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

function resourceFilters(query: CatalogQuery): ResourceFilters {
  const requested = [
    ['MUSIC_LINK', query.hasMusicLinks],
    ['SOCIAL', query.hasSocialLinks],
    ['CONTACT', query.hasContacts],
  ] as const;
  return requested.flatMap(([kind, value]) =>
    value === undefined ? [] : [[kind, value === 'true'] as const],
  );
}

async function catalogPage(
  tx: Prisma.TransactionClient,
  filters: CatalogFilters,
  sort: CatalogSort | 'priority',
  metric: PopularityMetric | undefined,
  minimum: string | undefined,
  after: CatalogPosition | undefined,
  take: number,
  historical: boolean,
): Promise<ArtistRow[]> {
  if (sort === 'priority') {
    // A full prefix page outranks every substring-only match.
    if (filters.search !== undefined && Number(after?.key?.[0] ?? 0) < 4) {
      const prefix = await tx.$queryRaw<ArtistRow[]>(
        artistsByPriority(
          filters,
          after,
          take,
          metric,
          minimum,
          true,
          historical,
        ),
      );
      if (prefix.length === take) return prefix;
    }
    return tx.$queryRaw<ArtistRow[]>(
      artistsByPriority(
        filters,
        after,
        take,
        metric,
        minimum,
        false,
        historical,
      ),
    );
  }
  if (sort === 'popularity' && metric) {
    const rows =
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
    return rows;
  }
  const { search, area } = filters;
  if (search !== undefined && area?.kind !== 'CITY' && !metric) {
    const head = await tx.$queryRaw<ArtistRow[]>(
      artistNameSearchProbe(search, filters, after, take),
    );
    if (head.length === take) return head;
    return tx.$queryRaw<ArtistRow[]>(
      artistsBySearch(search, filters, after, take),
    );
  }
  return tx.$queryRaw<ArtistRow[]>(
    artistsByName(filters, after, take, metric, minimum),
  );
}

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: CatalogQuery): Promise<CatalogResponse> {
    const search = query.q === undefined ? undefined : nameKey(query.q);
    const genreIds = [...new Set(query.genreIds)].sort();
    const artistKinds = [...new Set(query.artistKinds)].sort();
    const metric = popularityMetric(query);
    const resources = resourceFilters(query);
    const hasRecordings =
      query.hasRecordings === undefined
        ? undefined
        : query.hasRecordings === 'true';
    const minimum =
      query.minPopularity === undefined
        ? undefined
        : new Prisma.Decimal(query.minPopularity).toFixed();
    const cursorScope = [
      search,
      query.countryCode,
      query.regionId,
      query.cityId,
      genreIds,
      artistKinds,
      metric,
      minimum,
      // Keep the original cursor scope for clients without presence filters.
      ...(hasRecordings === undefined && !resources.length
        ? []
        : [[hasRecordings, resources]]),
    ];

    return this.prisma.$transaction(
      async (tx) => {
        const order =
          query.sort === undefined ? await activeCatalogOrder(tx) : undefined;
        const sort = query.sort ?? (order === undefined ? 'name' : 'priority');
        const historical = order?.historical ?? false;
        const { after, take, finish } = catalogPagination(
          query,
          sort,
          order === undefined ? cursorScope : [...cursorScope, order.revision],
          historical,
        );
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

        const filters = {
          search,
          area,
          genreIds,
          artistKinds,
          hasRecordings,
          resources,
        };
        const rows = await readPresencePage(
          tx,
          resources,
          after,
          take,
          (position, size) =>
            catalogPage(
              tx,
              filters,
              sort,
              metric,
              minimum,
              position,
              size,
              historical,
            ),
        );
        const { items, nextCursor } = finish(rows);
        const cards = await catalogCards(tx, items);
        const total =
          query.includeTotal === 'true'
            ? !after && nextCursor === null
              ? items.length
              : await countPresence(
                  tx,
                  catalogCount(filters, metric, minimum),
                  resources,
                )
            : undefined;
        return {
          items: cards,
          nextCursor,
          ...(total === undefined ? {} : { totalCount: total }),
        };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }
}
