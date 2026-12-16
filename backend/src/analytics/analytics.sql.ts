import { Prisma } from '../generated/prisma/client.js';
import type { AreaKind } from '../map/map.dto.js';
import type { PassportGenre } from '../map/passport.dto.js';
import { comparisonGenreLimit, overviewGenreLimit } from './analytics.dto.js';
import {
  artistMatchesGenres,
  artistPairsFromTargets,
  mapLinkKinds,
  territoryArtistPairs,
  territoryMembersFromTargets,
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

interface OverviewGenreRow {
  id: string;
  name: string;
  artistCount: number;
  cityCount?: number;
  regionCount?: number;
}

export interface OverviewRow extends ArtistCounts, GenreCounts {
  areaFound?: boolean;
  withGeography: bigint;
  countries: bigint;
  regions: bigint;
  cities: bigint;
  genres: OverviewGenreRow[];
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
  id: string;
  name: string;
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

interface OverviewOptions {
  area?: { kind: AreaKind; mapId: string };
  filters?: TerritoryArtistFilters;
  summaryGenreIds?: readonly string[];
  includeGenreGeography?: boolean;
}

function overviewSelection({
  area,
  filters = {},
}: OverviewOptions): Prisma.Sql {
  if (area) {
    const targets = Prisma.sql`SELECT id, kind FROM overview_targets`;
    return Prisma.sql`
      overview_targets AS MATERIALIZED (
        SELECT id, kind FROM geo_area WHERE kind = ${area.kind.toUpperCase()} AND map_id = ${area.mapId}
      ),
      scope_members AS (${territoryMembersFromTargets(targets)}),
      selected_artists AS MATERIALIZED (
        SELECT a.id, a.kind
        FROM (${artistPairsFromTargets(targets, filters)}) pairs
        JOIN artist a ON a.id = pairs.artist_id
      ),`;
  }
  const { artistKinds, genreIds } = filters;
  return Prisma.sql`
    selected_artists AS MATERIALIZED (
      SELECT a.id, a.kind FROM artist a
      WHERE ${artistKinds?.length ? Prisma.sql`a.kind = ANY(${artistKinds}::text[])` : Prisma.sql`TRUE`}
        ${genreIds?.length ? Prisma.sql`AND ${artistMatchesGenres(Prisma.sql`a.id`, genreIds)}` : Prisma.empty}
    ),`;
}

export function overviewStats(options: OverviewOptions = {}): Prisma.Sql {
  const { area, filters, summaryGenreIds, includeGenreGeography } = options;
  const scoped = Boolean(
    area || filters?.genreIds?.length || filters?.artistKinds?.length,
  );
  const artists = scoped
    ? Prisma.sql`selected_artists a`
    : Prisma.sql`artist a`;
  const selectedJoin = scoped
    ? Prisma.sql`JOIN selected_artists selected ON selected.id = ag.artist_id`
    : Prisma.empty;
  const areaMembership = area
    ? Prisma.sql`a.id IN (SELECT member_id FROM scope_members) AND`
    : Prisma.empty;
  const countryId =
    area && area.kind !== 'country'
      ? Prisma.sql`NULL::integer`
      : Prisma.sql`COALESCE(a.country_id, a.id)`;
  const regionId =
    area?.kind === 'city'
      ? Prisma.sql`NULL::integer`
      : Prisma.sql`CASE a.kind WHEN 'REGION' THEN a.id ELSE a.region_id END`;
  const genreRows = summaryGenreIds?.length
    ? Prisma.sql`
      SELECT g.id AS genre_id, g.code, g.name, COALESCE(stats.artist_count, 0) AS artist_count
      FROM genre g LEFT JOIN genre_stats stats ON g.id = stats.genre_id
      WHERE g.code = ANY(${summaryGenreIds}::text[])`
    : Prisma.sql`
      SELECT g.id AS genre_id, g.code, g.name, stats.artist_count
      FROM genre_stats stats JOIN genre g ON g.id = stats.genre_id
      ORDER BY stats.artist_count DESC, g.code COLLATE "C"
      LIMIT ${overviewGenreLimit}`;
  const genreGeography = includeGenreGeography
    ? Prisma.sql`,
      returned_genre_artists AS (
        SELECT DISTINCT genres.genre_id, ag.artist_id
        FROM top_genres genres
        JOIN genre_term term ON term.genre_id = genres.genre_id
        JOIN artist_genre ag USING (source_code, term_key)
        ${selectedJoin}
      ),
      genre_geography AS (
        SELECT ga.genre_id,
          count(DISTINCT a.id) FILTER (WHERE a.kind = 'CITY') AS "cityCount",
          count(DISTINCT ${regionId}) AS "regionCount"
        FROM returned_genre_artists ga
        JOIN artist_geo links ON links.artist_id = ga.artist_id AND links.kind = ANY(${mapLinkKinds}::text[])
        JOIN geo_area a ON a.id = links.area_id
        WHERE ${areaMembership} TRUE
        GROUP BY ga.genre_id
      )`
    : Prisma.empty;
  const genrePayload = includeGenreGeography
    ? Prisma.sql`${genreJson} || jsonb_build_object(
        'cityCount', COALESCE(geo."cityCount", 0), 'regionCount', COALESCE(geo."regionCount", 0)
      )`
    : genreJson;

  return Prisma.sql`
    WITH ${scoped ? overviewSelection(options) : Prisma.empty}
    artist_stats AS (SELECT ${artistCounts} FROM ${artists}),
    geo_artists AS (
      ${
        area
          ? Prisma.sql`SELECT "artistCount" AS artist_count FROM artist_stats`
          : Prisma.sql`
          SELECT count(DISTINCT ag.artist_id) AS artist_count
          FROM artist_geo ag ${selectedJoin}
          WHERE ag.kind = ANY(${mapLinkKinds}::text[])`
      }
    ),
    geo_stats AS (
      SELECT count(DISTINCT ${countryId}) AS countries,
        count(DISTINCT ${regionId}) AS regions,
        count(*) FILTER (WHERE a.kind = 'CITY') AS cities
      FROM geo_area a
      WHERE ${areaMembership} EXISTS (
        SELECT 1 FROM artist_geo ag ${selectedJoin}
        WHERE ag.area_id = a.id AND ag.kind = ANY(${mapLinkKinds}::text[])
      )
    ),
    genre_stats AS MATERIALIZED (
      SELECT term.genre_id, count(DISTINCT artist_id) AS artist_count
      FROM artist_genre ag ${genreJoin} ${selectedJoin}
      GROUP BY GROUPING SETS ((term.genre_id), ())
    ),
    top_genres AS (
      ${genreRows}
    )${genreGeography}
    SELECT artist_stats.*, geo_stats.*,
      ${area ? Prisma.sql`EXISTS (SELECT 1 FROM overview_targets) AS "areaFound",` : Prisma.empty}
      geo_artists.artist_count AS "withGeography",
      (SELECT artist_count FROM genre_stats WHERE genre_id IS NULL) AS "taggedArtistCount",
      (SELECT count(*) FROM genre_stats WHERE genre_id IS NOT NULL) AS "distinctGenreCount",
      COALESCE((
        SELECT jsonb_agg(${genrePayload} ORDER BY artist_count DESC, code COLLATE "C")
        FROM top_genres
        ${includeGenreGeography ? Prisma.sql`LEFT JOIN genre_geography geo USING (genre_id)` : Prisma.empty}
      ), '[]'::jsonb) AS genres
    FROM artist_stats CROSS JOIN geo_stats CROSS JOIN geo_artists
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
  pairs: Prisma.Sql,
  genreLimit: number,
): Prisma.Sql {
  return Prisma.sql`
    pairs AS MATERIALIZED (${pairs}),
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

function territorySummaryFrom(areas: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`
    FROM ${areas}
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
    WITH ${territorySummaryCtes(territoryArtistPairs(ids, {}, { orderByArtist: true }), genreLimit)}
    SELECT ${territorySummaryColumns}
    ${territorySummaryFrom(Prisma.sql`unnest(${ids}::integer[]) areas(area_id)`)}
  `;
}

export function comparisonStats(
  kind: string,
  ids: readonly string[],
  filters: TerritoryArtistFilters,
): Prisma.Sql {
  const pairs = artistPairsFromTargets(
    Prisma.sql`SELECT area_id AS id, kind FROM requested_areas`,
    filters,
    true,
  );
  return Prisma.sql`
    WITH matching_areas AS MATERIALIZED (
      SELECT id AS area_id, kind, map_id, name FROM geo_area
      WHERE kind = ${kind} AND map_id = ANY(${ids}::text[])
    ),
    requested_areas AS MATERIALIZED (
      SELECT * FROM matching_areas
      WHERE (SELECT count(*) FROM matching_areas) = ${ids.length}
    ),
    ${territorySummaryCtes(pairs, comparisonGenreLimit)},
    axis AS (SELECT DISTINCT id, code, name FROM top_genres),
    series AS (
      SELECT areas.area_id, jsonb_agg(
        jsonb_build_object('id', axis.code, 'name', axis.name, 'artistCount', COALESCE(stats.artist_count, 0))
        ORDER BY axis.code COLLATE "C"
      ) AS points
      FROM requested_areas areas CROSS JOIN axis
      LEFT JOIN genre_stats stats ON stats.area_id = areas.area_id AND stats.genre_id = axis.id
      GROUP BY areas.area_id
    )
    SELECT ${territorySummaryColumns},
      areas.map_id AS id, areas.name,
      COALESCE(series.points, '[]'::jsonb) AS series
    ${territorySummaryFrom(Prisma.sql`requested_areas areas`)}
    LEFT JOIN series USING (area_id)
  `;
}
