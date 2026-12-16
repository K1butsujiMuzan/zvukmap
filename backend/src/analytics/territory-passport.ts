import { Prisma } from '../generated/prisma/client.js';
import type { PassportResponse } from '../map/passport.dto.js';
import {
  territoryArtistCounts,
  territoryArtistPairs,
} from './territory-artists.js';

export const passportGenreLimit = 20;
export const passportPopularArtistLimit = 10;

export interface PassportMetric {
  sourceCode: string;
  platform: string;
  metricCode: string;
}

interface PassportSummaryRow {
  artistCount: bigint;
  groupCount: bigint | null;
  personCount: bigint | null;
  unknownCount: bigint | null;
  taggedArtistCount: bigint;
  distinctGenreCount: bigint;
  genres: { id: string; name: string; artistCount: number }[];
}

export function passportSummary(
  row: PassportSummaryRow,
): Pick<PassportResponse, 'artistCount' | 'artistTypes' | 'genres'> {
  const artistCount = Number(row.artistCount);
  if (!artistCount)
    return { artistCount: null, artistTypes: null, genres: null };
  const taggedArtistCount = Number(row.taggedArtistCount);
  return {
    artistCount,
    artistTypes: {
      group: Number(row.groupCount),
      person: Number(row.personCount),
      unknown: Number(row.unknownCount),
    },
    genres: {
      distinctGenreCount: Number(row.distinctGenreCount),
      taggedArtistCount,
      coverageRatio: taggedArtistCount / artistCount,
      items: row.genres.slice(0, passportGenreLimit),
      hasMore: row.genres.length > passportGenreLimit,
    },
  };
}

export type PassportStatsRow = PassportSummaryRow &
  (
    | { popularId: null }
    | {
        popularId: number;
        popularName: string;
        popularKind: 'GROUP' | 'PERSON' | null;
        popularValue: Prisma.Decimal;
        measuredAt: Date | null;
        observedAt: Date;
      }
  );

function selectedArtistIds(areaId: number): Prisma.Sql {
  // An ordered ID array lets PostgreSQL use the artist-leading indexes for
  // the attributes of this territory even when it overestimates the scope.
  return Prisma.sql`
    SELECT ARRAY(
      SELECT artist_id FROM (${territoryArtistPairs([areaId])}) pairs
      ORDER BY artist_id
    ) AS ids
  `;
}

export function passportStats(
  areaId: number,
  metric?: PassportMetric,
): Prisma.Sql {
  return Prisma.sql`
    WITH selected_artists AS MATERIALIZED (${selectedArtistIds(areaId)}),
    artist_stats AS (
      SELECT count(*) AS "artistCount",
        count(*) FILTER (WHERE a.kind = 'GROUP') AS "groupCount",
        count(*) FILTER (WHERE a.kind = 'PERSON') AS "personCount",
        count(*) FILTER (WHERE a.kind IS NULL) AS "unknownCount"
      FROM artist a
      WHERE a.id = ANY((SELECT ids FROM selected_artists)::integer[])
    ),
    genre_stats AS MATERIALIZED (
      SELECT gt.genre_id, count(DISTINCT ag.artist_id) AS artist_count
      FROM artist_genre ag
      JOIN genre_term gt ON (gt.source_code, gt.term_key) = (ag.source_code, ag.term_key)
      WHERE ag.artist_id = ANY((SELECT ids FROM selected_artists)::integer[])
      GROUP BY GROUPING SETS ((gt.genre_id), ())
    ),
    top_genres AS (
      SELECT g.code, g.name, stats.artist_count
      FROM genre_stats stats JOIN genre g ON g.id = stats.genre_id
      ORDER BY stats.artist_count DESC, g.code COLLATE "C" ASC
      LIMIT ${passportGenreLimit + 1}
    )
    SELECT artist_stats.*, totals.artist_count AS "taggedArtistCount",
      (SELECT count(*) FROM genre_stats WHERE genre_id IS NOT NULL) AS "distinctGenreCount",
      COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object('id', code, 'name', name, 'artistCount', artist_count)
          ORDER BY artist_count DESC, code COLLATE "C" ASC
        )
        FROM top_genres
      ), '[]'::jsonb) AS genres,
      ${
        metric
          ? Prisma.sql`popular.id AS "popularId", popular.name AS "popularName",
            popular.kind AS "popularKind", popular.value AS "popularValue",
            popular.measured_at AS "measuredAt", popular.observed_at AS "observedAt"`
          : Prisma.sql`NULL::integer AS "popularId"`
      }
    FROM artist_stats
    CROSS JOIN (SELECT artist_count FROM genre_stats WHERE genre_id IS NULL) totals
    ${
      metric
        ? Prisma.sql`LEFT JOIN (${popularityRows(metric)}) popular ON true
          ORDER BY popular.value DESC, popular.id ASC`
        : Prisma.empty
    }
  `;
}

function popularityRows(metric: PassportMetric): Prisma.Sql {
  // Keep the timestamps typed so Prisma decodes them as on artist cards.
  return Prisma.sql`
    SELECT a.id, a.name, a.kind, top.value, top.measured_at, top.observed_at
    FROM (
      SELECT p.artist_id, p.value, p.measured_at, p.observed_at
      FROM artist_popularity p
      WHERE p.source_code = ${metric.sourceCode} AND p.platform = ${metric.platform}
        AND p.metric_code = ${metric.metricCode}
        AND p.artist_id = ANY((SELECT ids FROM selected_artists)::integer[])
      ORDER BY p.value DESC, p.artist_id ASC
      LIMIT ${passportPopularArtistLimit}
    ) top
    JOIN artist a ON a.id = top.artist_id
  `;
}

export function passportChildRanks(
  childIds: readonly number[],
  genreIds: readonly string[],
  limit: number,
): Prisma.Sql {
  return Prisma.sql`
    SELECT child.id, counts.count
    FROM unnest(${childIds}::integer[]) child(id)
    LEFT JOIN (${territoryArtistCounts(childIds, { genreIds }, { scopeFirst: true })}) counts
      ON counts."areaId" = child.id
    ORDER BY counts.count DESC NULLS LAST, child.id ASC
    LIMIT ${limit + 1}
  `;
}
