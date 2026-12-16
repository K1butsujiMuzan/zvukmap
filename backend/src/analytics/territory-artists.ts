import { Prisma } from '../generated/prisma/client.js';

export const mapLinkKinds = [
  'ASSOCIATED_AREA',
  'BIRTH',
  'FORMATION',
  'BASED_IN',
];

interface TerritoryArtistFilters {
  artistKinds?: readonly string[];
  genreIds?: readonly string[];
  linkKinds?: readonly string[];
}

export function territoryMembers(targetIds: readonly number[]): Prisma.Sql {
  return Prisma.sql`
    WITH targets AS MATERIALIZED (
      SELECT id, kind FROM geo_area WHERE id = ANY(${targetIds}::integer[])
    )
      SELECT id AS area_id, id AS member_id FROM targets
      UNION ALL
      SELECT t.id, child.id FROM targets t JOIN geo_area child ON child.country_id = t.id
      WHERE t.kind = 'COUNTRY'
      UNION ALL
      SELECT t.id, child.id FROM targets t JOIN geo_area child ON child.region_id = t.id
      WHERE t.kind = 'REGION'
  `;
}

export function artistMatchesGenres(
  artistId: Prisma.Sql,
  genreIds: readonly string[],
): Prisma.Sql {
  return Prisma.sql`EXISTS (
      SELECT 1
      FROM artist_genre agn
      JOIN genre_term gt ON (gt.source_code, gt.term_key) = (agn.source_code, agn.term_key)
      JOIN genre g ON g.id = gt.genre_id
      WHERE agn.artist_id = ${artistId} AND g.code = ANY(${genreIds}::text[])
    )`;
}

/**
 * Produces a set of (area_id, artist_id) for a bounded set of local target IDs.
 */
export function territoryArtistPairs(
  targetIds: readonly number[],
  filters: TerritoryArtistFilters = {},
): Prisma.Sql {
  const kinds = filters.linkKinds ?? mapLinkKinds;
  return Prisma.sql`
    WITH territory_members AS (${territoryMembers(targetIds)})
    SELECT DISTINCT m.area_id, ag.artist_id
    FROM territory_members m
    JOIN artist_geo ag ON ag.area_id = m.member_id AND ag.kind = ANY(${kinds}::text[])
    ${filters.artistKinds?.length ? Prisma.sql`JOIN artist a ON a.id = ag.artist_id AND a.kind = ANY(${filters.artistKinds}::text[])` : Prisma.empty}
    ${
      filters.genreIds?.length
        ? Prisma.sql`WHERE ${artistMatchesGenres(Prisma.sql`ag.artist_id`, filters.genreIds)}`
        : Prisma.empty
    }
  `;
}

export function territoryArtistCounts(
  targetIds: readonly number[],
  filters: TerritoryArtistFilters,
  options?: { scopeFirst?: boolean },
): Prisma.Sql {
  const { genreIds, ...scopeFilters } = filters;
  if (options?.scopeFirst && genreIds?.length) {
    return Prisma.sql`
      WITH scoped_pairs AS MATERIALIZED (
        ${territoryArtistPairs(targetIds, scopeFilters)}
      )
      SELECT area_id AS "areaId", count(*) AS count
      FROM scoped_pairs pairs
      WHERE ${artistMatchesGenres(Prisma.sql`pairs.artist_id`, genreIds)}
      GROUP BY area_id
    `;
  }
  return Prisma.sql`
    SELECT area_id AS "areaId", count(*) AS count
    FROM (${territoryArtistPairs(targetIds, filters)}) pairs
    GROUP BY area_id
  `;
}
