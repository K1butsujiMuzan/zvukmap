import {
  artistMatchesGenres,
  mapLinkKinds,
  territoryMembers,
} from '../analytics/territory-artists.js';
import { Prisma } from '../generated/prisma/client.js';
import type { ArtistKind } from '../map/map.dto.js';
import type { CatalogPosition } from './catalog-pagination.js';

export interface CatalogFilters {
  search: string | undefined;
  area: { id: number; kind: string } | undefined;
  genreIds: string[];
  artistKinds: ArtistKind[];
}

export interface PopularityMetric {
  sourceCode: string;
  platform: string;
  metricCode: string;
}

export interface ArtistRow extends CatalogPosition {
  name: string;
  kind: ArtistKind | null;
}

export function substringPattern(search: string): string {
  return `%${search.replace(/[!%_]/gu, '!$&')}%`;
}

function territoryFilter(area: CatalogFilters['area']): Prisma.Sql {
  if (!area) return Prisma.empty;
  if (area.kind === 'CITY') {
    // A city has no descendants. Start with its indexed, bounded set of links.
    return Prisma.sql`AND a.id IN (
      SELECT DISTINCT artist_id FROM artist_geo
      WHERE area_id = ${area.id} AND kind = ANY(${mapLinkKinds}::text[])
    )`;
  }
  return Prisma.sql`AND EXISTS (
    SELECT 1 FROM (${territoryMembers([area.id])}) members
    JOIN artist_geo ag ON ag.area_id = members.member_id
    WHERE ag.artist_id = a.id AND ag.kind = ANY(${mapLinkKinds}::text[])
  )`;
}

export function catalogFiltersSql(filters: CatalogFilters): Prisma.Sql {
  const { search, area, genreIds, artistKinds } = filters;
  const pattern = search === undefined ? undefined : substringPattern(search);
  return Prisma.sql`
    ${
      pattern === undefined
        ? Prisma.empty
        : Prisma.sql`AND (
      a.name_key LIKE ${pattern} ESCAPE '!'
      OR EXISTS (
        SELECT 1 FROM artist_alias alias
        WHERE alias.artist_id = a.id AND alias.name_key LIKE ${pattern} ESCAPE '!'
      )
    )`
    }
    ${territoryFilter(area)}
    ${genreIds.length ? Prisma.sql`AND ${artistMatchesGenres(Prisma.sql`a.id`, genreIds)}` : Prisma.empty}
    ${artistKinds.length ? Prisma.sql`AND a.kind = ANY(${artistKinds}::text[])` : Prisma.empty}
  `;
}

function nameAfter(after: CatalogPosition | undefined): Prisma.Sql {
  return after
    ? Prisma.sql`AND (a.name_key, a.id) > (${after.key}, ${after.id})`
    : Prisma.empty;
}

export function artistNameSearchProbe(
  search: string,
  filters: CatalogFilters,
  after: CatalogPosition | undefined,
  take: number,
): Prisma.Sql {
  const pattern = substringPattern(search);
  return Prisma.sql`
    WITH head AS MATERIALIZED (
      SELECT a.id, a.name, a.kind, a.name_key
      FROM artist a
      WHERE TRUE ${nameAfter(after)}
      ORDER BY a.name_key, a.id
      LIMIT 2048
    )
    SELECT a.id, a.name, a.kind, a.name_key AS key
    FROM head a
    WHERE (a.name_key LIKE ${pattern} ESCAPE '!' OR (
      SELECT true FROM artist_alias alias
      WHERE alias.artist_id = a.id AND alias.name_key LIKE ${pattern} ESCAPE '!'
      LIMIT 1
    ))
      ${catalogFiltersSql({ ...filters, search: undefined })}
    ORDER BY a.name_key, a.id
    LIMIT ${take}
  `;
}

export function artistsBySearch(
  search: string,
  filters: CatalogFilters,
  after: CatalogPosition | undefined,
  take: number,
): Prisma.Sql {
  const pattern = substringPattern(search);
  return Prisma.sql`
    WITH matches AS (
      SELECT a.id FROM artist a
        WHERE a.name_key LIKE ${pattern} ESCAPE '!' ${nameAfter(after)}
      UNION
      SELECT artist_id FROM artist_alias
        WHERE name_key LIKE ${pattern} ESCAPE '!'
    )
    SELECT a.id, a.name, a.kind, a.name_key AS key
    FROM matches JOIN artist a USING (id)
    WHERE TRUE ${nameAfter(after)}
      ${catalogFiltersSql({ ...filters, search: undefined })}
    ORDER BY a.name_key, a.id
    LIMIT ${take}
  `;
}

export function artistsByName(
  filters: CatalogFilters,
  after: CatalogPosition | undefined,
  take: number,
  metric?: PopularityMetric,
  minimum?: string,
): Prisma.Sql {
  return Prisma.sql`
    SELECT a.id, a.name, a.kind, a.name_key AS key
    FROM artist a
    WHERE TRUE
      ${nameAfter(after)}
      ${catalogFiltersSql(filters)}
      ${
        metric && minimum !== undefined
          ? Prisma.sql`AND EXISTS (
        SELECT 1 FROM artist_popularity p
        WHERE p.artist_id = a.id AND ${metricSql(metric)} AND p.value >= ${minimum}::numeric
      )`
          : Prisma.empty
      }
    ORDER BY a.name_key, a.id
    LIMIT ${take}
  `;
}

function metricSql(metric: PopularityMetric): Prisma.Sql {
  return Prisma.sql`p.source_code = ${metric.sourceCode}
    AND p.platform = ${metric.platform}
    AND p.metric_code = ${metric.metricCode}`;
}

export function artistsWithPopularity(
  filters: CatalogFilters,
  metric: PopularityMetric,
  minimum: string | undefined,
  after: CatalogPosition | undefined,
  take: number,
): Prisma.Sql {
  return Prisma.sql`
    SELECT a.id, a.name, a.kind, p.value::text AS key
    FROM artist_popularity p
    JOIN artist a ON a.id = p.artist_id
    WHERE ${metricSql(metric)}
      ${minimum === undefined ? Prisma.empty : Prisma.sql`AND p.value >= ${minimum}::numeric`}
      ${
        after
          ? Prisma.sql`AND p.value <= ${after.key}::numeric
        AND (p.value < ${after.key}::numeric OR p.artist_id > ${after.id})`
          : Prisma.empty
      }
      ${catalogFiltersSql(filters)}
    ORDER BY p.value DESC, p.artist_id
    LIMIT ${take}
  `;
}

export function artistsWithoutPopularity(
  filters: CatalogFilters,
  metric: PopularityMetric,
  afterId: number,
  take: number,
): Prisma.Sql {
  return Prisma.sql`
    SELECT a.id, a.name, a.kind, NULL::text AS key
    FROM artist a
    WHERE a.id > ${afterId} AND NOT EXISTS (
      SELECT 1 FROM artist_popularity p
      WHERE p.artist_id = a.id AND ${metricSql(metric)}
    )
      ${catalogFiltersSql(filters)}
    ORDER BY a.id
    LIMIT ${take}
  `;
}
