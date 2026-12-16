import { Prisma } from '../generated/prisma/client.js';
import type { PassportGenre } from '../map/passport.dto.js';
import { comparisonGenreLimit, overviewGenreLimit } from './analytics.dto.js';
import {
  artistPairsFromTargets,
  mapLinkKinds,
  territoryArtistPairs,
} from './territory-artists.js';
import type { TerritoryArtistFilters } from './territory-artists.js';

interface GenreCounts {
  taggedArtistCount: bigint;
  distinctGenreCount: bigint;
}

interface ArtistCounts {
  artistCount: bigint;
  groupCount: bigint | null;
  personCount: bigint | null;
  unknownCount: bigint | null;
}

export interface OverviewRow extends ArtistCounts, GenreCounts {
  withGeography: bigint;
  countries: bigint;
  regions: bigint;
  cities: bigint;
  genres: PassportGenre[];
}

export interface RankingRow extends GenreCounts {
  id: string;
  name: string;
  artistCount: bigint;
}

export interface TerritorySummaryRow extends ArtistCounts, GenreCounts {
  areaId: number;
  genres: PassportGenre[];
}

export interface ComparisonRow extends TerritorySummaryRow {
  series: PassportGenre[];
}

const artistCounts = Prisma.sql`
  count(*) AS "artistCount",
  count(*) FILTER (WHERE a.kind = 'GROUP') AS "groupCount",
  count(*) FILTER (WHERE a.kind = 'PERSON') AS "personCount",
  count(*) FILTER (WHERE a.kind IS NULL) AS "unknownCount"
`;

const genreJoin = Prisma.sql`JOIN genre_term term USING (source_code, term_key)`;

// Both inputs can join in artist order using the existing artist-leading keys.
const orderedGenreLinks = Prisma.sql`(
  SELECT ag.artist_id, term.genre_id FROM artist_genre ag ${genreJoin}
  ORDER BY ag.artist_id
) tagged`;

const genreJson = Prisma.sql`jsonb_build_object('id', code, 'name', name, 'artistCount', artist_count)`;

export function overviewStats(): Prisma.Sql {
  return Prisma.sql`
    WITH artist_stats AS (SELECT ${artistCounts} FROM artist a),
    geo_counts AS MATERIALIZED (
      SELECT area_id, count(DISTINCT artist_id) AS artist_count
      FROM artist_geo
      WHERE kind = ANY(${mapLinkKinds}::text[])
      GROUP BY GROUPING SETS ((area_id), ())
    ),
    geo_stats AS (
      SELECT count(DISTINCT COALESCE(a.country_id, a.id)) AS countries,
        count(DISTINCT CASE a.kind WHEN 'REGION' THEN a.id ELSE a.region_id END) AS regions,
        count(*) FILTER (WHERE a.kind = 'CITY') AS cities
      FROM geo_counts counts JOIN geo_area a ON a.id = counts.area_id
    ),
    genre_stats AS MATERIALIZED (
      SELECT term.genre_id, count(DISTINCT artist_id) AS artist_count
      FROM artist_genre ag ${genreJoin}
      GROUP BY GROUPING SETS ((term.genre_id), ())
    ),
    top_genres AS (
      SELECT g.code, g.name, stats.artist_count
      FROM genre_stats stats JOIN genre g ON g.id = stats.genre_id
      ORDER BY stats.artist_count DESC, g.code COLLATE "C"
      LIMIT ${overviewGenreLimit}
    )
    SELECT artist_stats.*, geo_stats.*,
      (SELECT artist_count FROM geo_counts WHERE area_id IS NULL) AS "withGeography",
      (SELECT artist_count FROM genre_stats WHERE genre_id IS NULL) AS "taggedArtistCount",
      (SELECT count(*) FROM genre_stats WHERE genre_id IS NOT NULL) AS "distinctGenreCount",
      COALESCE((
        SELECT jsonb_agg(${genreJson} ORDER BY artist_count DESC, code COLLATE "C")
        FROM top_genres
      ), '[]'::jsonb) AS genres
    FROM artist_stats CROSS JOIN geo_stats
  `;
}

interface RankingScope {
  kind: string;
  parent?: { kind: 'country' | 'region'; id: number };
}

export function rankingStats(
  { kind, parent }: RankingScope,
  filters: TerritoryArtistFilters,
  metric: 'artists' | 'genres',
  limit: number,
): Prisma.Sql {
  const parentFilter = parent
    ? parent.kind === 'country'
      ? Prisma.sql`AND country_id = ${parent.id}`
      : Prisma.sql`AND region_id = ${parent.id}`
    : Prisma.empty;
  const pairs = artistPairsFromTargets(
    Prisma.sql`SELECT id, kind FROM rank_targets`,
    filters,
    metric === 'genres',
  );
  const counts =
    metric === 'genres'
      ? Prisma.sql`
      WITH pairs AS MATERIALIZED (${pairs}),
      artist_counts AS (SELECT area_id, count(*) AS "artistCount" FROM pairs GROUP BY area_id),
      genre_counts AS (
        SELECT pairs.area_id,
          count(DISTINCT pairs.artist_id) AS "taggedArtistCount",
          count(DISTINCT tagged.genre_id) AS "distinctGenreCount"
        FROM pairs JOIN ${orderedGenreLinks} ON tagged.artist_id = pairs.artist_id
        GROUP BY pairs.area_id
      )
      SELECT artist_counts.*,
        COALESCE(genre_counts."taggedArtistCount", 0) AS "taggedArtistCount",
        COALESCE(genre_counts."distinctGenreCount", 0) AS "distinctGenreCount"
      FROM artist_counts LEFT JOIN genre_counts USING (area_id)`
      : Prisma.sql`
      SELECT area_id, count(*) AS "artistCount",
        0::bigint AS "taggedArtistCount", 0::bigint AS "distinctGenreCount"
      FROM (${pairs}) pairs
      GROUP BY area_id`;
  const score =
    metric === 'genres'
      ? Prisma.sql`"distinctGenreCount"`
      : Prisma.sql`"artistCount"`;
  return Prisma.sql`
    WITH rank_targets AS MATERIALIZED (
      SELECT id, kind, map_id, name FROM geo_area WHERE kind = ${kind} ${parentFilter}
    )
    SELECT t.map_id AS id, t.name, counts."artistCount", counts."taggedArtistCount", counts."distinctGenreCount"
    FROM (${counts}) counts JOIN rank_targets t ON t.id = counts.area_id
    ORDER BY ${score} DESC, t.map_id COLLATE "C"
    LIMIT ${limit + 1}
  `;
}

function territorySummaryCtes(
  ids: readonly number[],
  genreLimit: number,
): Prisma.Sql {
  return Prisma.sql`
    WITH pairs AS MATERIALIZED (${territoryArtistPairs(ids, {}, { orderByArtist: true })}),
    artist_stats AS (
      SELECT pairs.area_id, ${artistCounts}
      FROM pairs JOIN artist a ON a.id = pairs.artist_id
      GROUP BY pairs.area_id
    ),
    genre_stats AS MATERIALIZED (
      SELECT pairs.area_id, tagged.genre_id, count(DISTINCT pairs.artist_id) AS artist_count
      FROM pairs JOIN ${orderedGenreLinks} ON tagged.artist_id = pairs.artist_id
      GROUP BY GROUPING SETS ((pairs.area_id, tagged.genre_id), (pairs.area_id))
    ),
    genre_counts AS (
      SELECT area_id, count(genre_id) AS "distinctGenreCount",
        max(artist_count) FILTER (WHERE genre_id IS NULL) AS "taggedArtistCount"
      FROM genre_stats GROUP BY area_id
    ),
    top_genres AS MATERIALIZED (
      SELECT * FROM (
        SELECT stats.area_id, g.id, g.code, g.name, stats.artist_count,
          row_number() OVER (PARTITION BY stats.area_id ORDER BY stats.artist_count DESC, g.code COLLATE "C") AS place
        FROM genre_stats stats JOIN genre g ON g.id = stats.genre_id
      ) ranked
      WHERE place <= ${genreLimit}
    ),
    leaders AS (
      SELECT area_id, jsonb_agg(${genreJson} ORDER BY place) AS genres
      FROM top_genres GROUP BY area_id
    )
  `;
}

const territorySummaryColumns = Prisma.sql`
  areas.area_id AS "areaId",
  COALESCE(a."artistCount", 0) AS "artistCount", a."groupCount", a."personCount", a."unknownCount",
  COALESCE(g."taggedArtistCount", 0) AS "taggedArtistCount",
  COALESCE(g."distinctGenreCount", 0) AS "distinctGenreCount",
  COALESCE(leaders.genres, '[]'::jsonb) AS genres
`;

function territorySummaryFrom(ids: readonly number[]): Prisma.Sql {
  return Prisma.sql`
    FROM unnest(${ids}::integer[]) areas(area_id)
    LEFT JOIN artist_stats a USING (area_id)
    LEFT JOIN genre_counts g USING (area_id)
    LEFT JOIN leaders USING (area_id)
  `;
}

export function territorySummaries(
  ids: readonly number[],
  genreLimit: number,
): Prisma.Sql {
  return Prisma.sql`
    ${territorySummaryCtes(ids, genreLimit)}
    SELECT ${territorySummaryColumns}
    ${territorySummaryFrom(ids)}
  `;
}

export function comparisonStats(ids: readonly number[]): Prisma.Sql {
  return Prisma.sql`
    ${territorySummaryCtes(ids, comparisonGenreLimit)},
    axis AS (SELECT DISTINCT id, code, name FROM top_genres),
    series AS (
      SELECT areas.area_id, jsonb_agg(
        jsonb_build_object('id', axis.code, 'name', axis.name, 'artistCount', COALESCE(stats.artist_count, 0))
        ORDER BY axis.code COLLATE "C"
      ) AS points
      FROM unnest(${ids}::integer[]) areas(area_id) CROSS JOIN axis
      LEFT JOIN genre_stats stats ON stats.area_id = areas.area_id AND stats.genre_id = axis.id
      GROUP BY areas.area_id
    )
    SELECT ${territorySummaryColumns},
      COALESCE(series.points, '[]'::jsonb) AS series
    ${territorySummaryFrom(ids)}
    LEFT JOIN series USING (area_id)
  `;
}
