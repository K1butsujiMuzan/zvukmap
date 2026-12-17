import {
  artistMatchesGenres,
  mapLinkKinds,
  territoryMembers,
} from '../analytics/territory-artists.js';
import { Prisma } from '../generated/prisma/client.js';
import type { ArtistKind } from '../map/map.dto.js';
import type { CatalogPosition } from './catalog-pagination.js';
import { presenceCount, resourceFiltersSql } from './catalog-presence.js';
import type { PresenceCandidate, ResourceFilters } from './catalog-presence.js';

export interface CatalogFilters {
  search: string | undefined;
  area: { id: number; kind: string } | undefined;
  genreIds: string[];
  artistKinds: ArtistKind[];
  hasRecordings?: boolean;
  resources: ResourceFilters;
}

export interface PopularityMetric {
  sourceCode: string;
  platform: string;
  metricCode: string;
}

export interface ArtistRow extends PresenceCandidate {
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
  const { search, area, genreIds, artistKinds, hasRecordings } = filters;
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
    ${
      hasRecordings === undefined
        ? Prisma.empty
        : Prisma.sql`
      AND ${hasRecordings ? Prisma.empty : Prisma.sql`NOT`} EXISTS (SELECT 1 FROM recording_artist credit WHERE credit.artist_id = a.id)
    `
    }
  `;
}

export function resourceMatchSql(resources: ResourceFilters) {
  return {
    column: resources.length
      ? Prisma.sql`, availability.matched AS "resourceMatch"`
      : Prisma.empty,
    join: resources.length
      ? Prisma.sql`CROSS JOIN LATERAL (SELECT (${resourceFiltersSql(resources)}) AS matched) availability`
      : Prisma.empty,
    where: resources.length
      ? Prisma.sql`AND availability.matched IS NOT FALSE`
      : Prisma.empty,
  };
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
  const resources = resourceMatchSql(filters.resources);
  return Prisma.sql`
    WITH head AS MATERIALIZED (
      SELECT a.id, a.name, a.kind, a.name_key
      FROM artist a
      WHERE TRUE ${nameAfter(after)}
      ORDER BY a.name_key, a.id
      LIMIT 2048
    )
    SELECT a.id, a.name, a.kind, a.name_key AS key ${resources.column}
    FROM head a
    ${resources.join}
    WHERE (a.name_key LIKE ${pattern} ESCAPE '!' OR (
      SELECT true FROM artist_alias alias
      WHERE alias.artist_id = a.id AND alias.name_key LIKE ${pattern} ESCAPE '!'
      LIMIT 1
    ))
      ${catalogFiltersSql({ ...filters, search: undefined })}
      ${resources.where}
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
  const resources = resourceMatchSql(filters.resources);
  return Prisma.sql`
    WITH matches AS (${artistSearchMatches(search, after)})
    SELECT a.id, a.name, a.kind, a.name_key AS key ${resources.column}
    FROM matches JOIN artist a USING (id)
    ${resources.join}
    WHERE TRUE ${nameAfter(after)}
      ${catalogFiltersSql({ ...filters, search: undefined })}
      ${resources.where}
    ORDER BY a.name_key, a.id
    LIMIT ${take}
  `;
}

function artistSearchMatches(
  search: string,
  after?: CatalogPosition,
): Prisma.Sql {
  const pattern = substringPattern(search);
  return Prisma.sql`
    SELECT a.id FROM artist a
    WHERE a.name_key LIKE ${pattern} ESCAPE '!' ${nameAfter(after)}
    UNION
    SELECT artist_id FROM artist_alias
    WHERE name_key LIKE ${pattern} ESCAPE '!'
  `;
}

export function artistsByName(
  filters: CatalogFilters,
  after: CatalogPosition | undefined,
  take: number,
  metric?: PopularityMetric,
  minimum?: string,
): Prisma.Sql {
  const resources = resourceMatchSql(filters.resources);
  return Prisma.sql`
    SELECT a.id, a.name, a.kind, a.name_key AS key ${resources.column}
    FROM artist a
    ${resources.join}
    WHERE TRUE
      ${nameAfter(after)}
      ${orderedCatalogFiltersSql(filters)}
      ${minimumPopularitySql(metric, minimum)}
      ${resources.where}
    ORDER BY a.name_key, a.id
    LIMIT ${take}
  `;
}

export function orderedCatalogFiltersSql(filters: CatalogFilters): Prisma.Sql {
  // Keep the ordered page scan independent of the 19M-row recording table.
  // A scalar lookup cannot be flattened into a full recording aggregation.
  const probe =
    !filters.area &&
    !filters.genreIds.length &&
    !filters.artistKinds.length &&
    filters.hasRecordings !== undefined;
  if (!probe) return catalogFiltersSql(filters);
  return Prisma.sql`${catalogFiltersSql({ ...filters, hasRecordings: undefined })}
    AND (SELECT true FROM recording_artist credit WHERE credit.artist_id = a.id LIMIT 1)
    IS ${filters.hasRecordings ? Prisma.sql`TRUE` : Prisma.sql`NULL`}`;
}

export function minimumPopularitySql(
  metric?: PopularityMetric,
  minimum?: string,
): Prisma.Sql {
  if (!metric || minimum === undefined) return Prisma.empty;
  return Prisma.sql`AND EXISTS (
    SELECT 1 FROM artist_popularity p
    WHERE p.artist_id = a.id AND ${metricSql(metric)} AND p.value >= ${minimum}::numeric
  )`;
}

export function catalogCount(
  filters: CatalogFilters,
  metric?: PopularityMetric,
  minimum?: string,
) {
  const { search, area } = filters;
  const bySearch = search !== undefined && area?.kind !== 'CITY';
  // Count each territory member once before checking credits or resources.
  // The artist_geo FK makes a second artist lookup unnecessary.
  if (
    area &&
    area.kind !== 'CITY' &&
    search === undefined &&
    !filters.genreIds.length &&
    !filters.artistKinds.length &&
    minimum === undefined &&
    (filters.resources.length || filters.hasRecordings !== undefined)
  ) {
    return presenceCount(
      Prisma.sql`FROM (
      SELECT DISTINCT ag.artist_id AS id FROM (${territoryMembers([area.id])}) members
      CROSS JOIN LATERAL (
        SELECT artist_id FROM artist_geo
        WHERE area_id = members.member_id AND kind = ANY(${mapLinkKinds}::text[])
        OFFSET 0
      ) ag
      ORDER BY ag.artist_id
    ) a WHERE TRUE ${catalogFiltersSql({ ...filters, area: undefined })}`,
      filters.resources,
    );
  }
  const candidates = bySearch
    ? Prisma.sql`FROM (${artistSearchMatches(search)}) matches JOIN artist a USING (id)`
    : Prisma.sql`FROM artist a`;
  const where = Prisma.sql`WHERE TRUE
      ${catalogFiltersSql(bySearch ? { ...filters, search: undefined } : filters)}
      ${minimumPopularitySql(metric, minimum)}
  `;
  const global =
    !area &&
    search === undefined &&
    !filters.genreIds.length &&
    !filters.artistKinds.length &&
    minimum === undefined;
  // Every credit references an artist. Count each credited artist once,
  // including when several recordings or providers credit the same artist.
  if (global && filters.hasRecordings !== undefined) {
    const credited = Prisma.sql`SELECT DISTINCT artist_id AS id FROM recording_artist`;
    if (!filters.resources.length) {
      const universe = filters.hasRecordings
        ? Prisma.empty
        : Prisma.sql`(SELECT count(*) FROM artist) -`;
      return Prisma.sql`SELECT (${universe} count(*))::integer AS total FROM (${credited}) credits`;
    }
    // Positive filters already supply unique candidate IDs. Stop at
    // the first credit instead of grouping the whole credit table again.
    if (filters.resources.some(([, present]) => present)) {
      return presenceCount(
        Prisma.sql`${candidates} ${where}`,
        filters.resources,
        Prisma.sql`WHERE TRUE ${orderedCatalogFiltersSql(filters)}`,
      );
    }
    const source = filters.hasRecordings
      ? Prisma.sql`FROM (${credited}) a`
      : Prisma.sql`FROM artist a LEFT JOIN (${credited}) c ON c.id = a.id WHERE c.id IS NULL`;
    return presenceCount(source, filters.resources, Prisma.empty);
  }
  return presenceCount(
    Prisma.sql`${candidates} ${where}`,
    filters.resources,
    global ? where : undefined,
  );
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
  const resources = resourceMatchSql(filters.resources);
  return Prisma.sql`
    SELECT a.id, a.name, a.kind, p.value::text AS key ${resources.column}
    FROM artist_popularity p
    JOIN artist a ON a.id = p.artist_id
    ${resources.join}
    WHERE ${metricSql(metric)}
      ${minimum === undefined ? Prisma.empty : Prisma.sql`AND p.value >= ${minimum}::numeric`}
      ${
        after
          ? Prisma.sql`AND p.value <= ${after.key}::numeric
        AND (p.value < ${after.key}::numeric OR p.artist_id > ${after.id})`
          : Prisma.empty
      }
      ${catalogFiltersSql(filters)}
      ${resources.where}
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
  const resources = resourceMatchSql(filters.resources);
  return Prisma.sql`
    SELECT a.id, a.name, a.kind, NULL::text AS key ${resources.column}
    FROM artist a
    ${resources.join}
    WHERE a.id > ${afterId} AND NOT EXISTS (
      SELECT 1 FROM artist_popularity p
      WHERE p.artist_id = a.id AND ${metricSql(metric)}
    )
      ${catalogFiltersSql(filters)}
      ${resources.where}
    ORDER BY a.id
    LIMIT ${take}
  `;
}
