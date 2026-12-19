import { Prisma } from '../generated/prisma/client.js';

export const mapLinkKinds = [
  'ASSOCIATED_AREA',
  'BIRTH',
  'FORMATION',
  'BASED_IN',
];

export interface TerritoryArtistFilters {
  artistKinds?: readonly string[];
  genreIds?: readonly string[];
  linkKinds?: readonly string[];
}

export function territoryMembers(targetIds: readonly number[]): Prisma.Sql {
  return territoryMembersFromTargets(
    Prisma.sql`SELECT id, kind FROM geo_area WHERE id = ANY(${targetIds}::integer[])`,
  );
}

export function territoryMembersFromTargets(targets: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    WITH targets AS MATERIALIZED (${targets})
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
  options?: { orderByArtist: true },
): Prisma.Sql {
  return artistPairsFromMembers(
    territoryMembers(targetIds),
    filters,
    options?.orderByArtist,
  );
}

export function artistPairsFromTargets(
  targets: Prisma.Sql,
  filters: TerritoryArtistFilters,
  orderByArtist = false,
): Prisma.Sql {
  return artistPairsFromMembers(
    territoryMembersFromTargets(targets),
    filters,
    orderByArtist,
  );
}

function artistPairsFromMembers(
  members: Prisma.Sql,
  filters: TerritoryArtistFilters,
  orderByArtist = false,
): Prisma.Sql {
  const kinds = filters.linkKinds ?? mapLinkKinds;
  return Prisma.sql`
    WITH territory_members AS (${members})
    SELECT DISTINCT m.area_id, ag.artist_id
    FROM territory_members m
    JOIN artist_geo ag ON ag.area_id = m.member_id AND ag.kind = ANY(${kinds}::text[])
    ${filters.artistKinds?.length ? Prisma.sql`JOIN artist a ON a.id = ag.artist_id AND a.kind = ANY(${filters.artistKinds}::text[])` : Prisma.empty}
    ${
      filters.genreIds?.length
        ? Prisma.sql`WHERE ${artistMatchesGenres(Prisma.sql`ag.artist_id`, filters.genreIds)}`
        : Prisma.empty
    }
    ${orderByArtist ? Prisma.sql`ORDER BY ag.artist_id, m.area_id` : Prisma.empty}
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
