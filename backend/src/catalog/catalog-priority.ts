import { Prisma } from '../generated/prisma/client.js';
import type { CatalogPosition } from './catalog-pagination.js';
import {
  catalogFiltersSql,
  minimumPopularitySql,
  orderedCatalogFiltersSql,
  resourceMatchSql,
  substringPattern,
} from './catalog-sql.js';
import type { CatalogFilters, PopularityMetric } from './catalog-sql.js';

export const priorityCursorKey =
  /^[0-5]:[0-4]:(?:1(?:\.0{1,6})?|-?[0-9]{1,18}(?:\.[0-9]{1,6})?):(?:[1-9][0-9]{0,3}|10000|2147483647):[0-3]$/u;
export const historicalCursorKey =
  /^[0-5]:[0-4]:[01]:(?:1(?:\.0{1,6})?|-?[0-9]{1,18}(?:\.[0-9]{1,6})?):(?:[1-9][0-9]{0,3}|10000|2147483647):[0-3]$/u;

export async function activeCatalogOrder(tx: Prisma.TransactionClient) {
  const [state] = await tx.$queryRaw<
    { revision: number; historical: boolean }[]
  >`
    SELECT revision, historical_active AS historical
    FROM artist_catalog_order_state WHERE id = 1 AND ready
  `;
  return state;
}

export function artistsByPriority(
  filters: CatalogFilters,
  after: CatalogPosition | undefined,
  take: number,
  metric?: PopularityMetric,
  minimum?: string,
  prefixOnly = false,
  historical = false,
): Prisma.Sql {
  const resources = resourceMatchSql(filters.resources);
  const search = filters.search;
  const history = historical ? Prisma.sql`o.historical_order,` : Prisma.empty;
  const rank = Prisma.sql`o.tier, ${history} o.popularity_order, o.editorial_order, o.missing_facts`;
  const relevance =
    search === undefined ? Prisma.sql`0` : Prisma.sql`m.relevance`;
  const position = after?.key?.split(':');
  const popularityIndex = historical ? 3 : 2;
  const cursor =
    position && after
      ? Prisma.sql`AND (${search === undefined ? Prisma.empty : Prisma.sql`${relevance},`} ${rank}, o.artist_id) > (
        ${search === undefined ? Prisma.empty : Prisma.sql`${position[0]}::integer,`}
        ${position[1]}::smallint,
        ${historical ? Prisma.sql`${position[2]}::smallint,` : Prisma.empty}
        ${position[popularityIndex]}::numeric,
        ${position[popularityIndex + 1]}::integer, ${position[popularityIndex + 2]}::smallint, ${after.id}::integer
      )`
      : Prisma.empty;
  const pattern = search === undefined ? undefined : substringPattern(search);
  const prefix = pattern?.slice(1);
  const matchPattern = prefixOnly ? prefix : pattern;
  const matches =
    pattern === undefined
      ? Prisma.empty
      : Prisma.sql`
    WITH matches AS (
      SELECT id, min(relevance) AS relevance FROM (
        SELECT id, CASE WHEN name_key = ${search} THEN 0
          WHEN name_key LIKE ${prefix} ESCAPE '!' THEN 2 ELSE 4 END AS relevance
        FROM artist WHERE name_key LIKE ${matchPattern} ESCAPE '!'
        UNION ALL
        SELECT artist_id, CASE WHEN name_key = ${search} THEN 1
          WHEN name_key LIKE ${prefix} ESCAPE '!' THEN 3 ELSE 5 END AS relevance
        FROM artist_alias WHERE name_key LIKE ${matchPattern} ESCAPE '!'
      ) hits GROUP BY id
    )`;
  return Prisma.sql`
    ${matches}
    SELECT a.id, a.name, a.kind, concat_ws(':', ${relevance}, ${rank}) AS key ${resources.column}
    FROM artist_catalog_order o JOIN artist a ON a.id = o.artist_id
    ${search === undefined ? Prisma.empty : Prisma.sql`JOIN matches m ON m.id = a.id`}
    ${resources.join}
    WHERE TRUE ${cursor}
      ${search === undefined ? orderedCatalogFiltersSql(filters) : catalogFiltersSql({ ...filters, search: undefined })}
      ${minimumPopularitySql(metric, minimum)}
      ${resources.where}
    ORDER BY ${search === undefined ? Prisma.empty : Prisma.sql`${relevance},`} ${rank}, o.artist_id
    LIMIT ${take}
  `;
}
