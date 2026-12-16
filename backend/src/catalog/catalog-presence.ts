import { Prisma } from '../generated/prisma/client.js';
import type { CatalogPosition } from './catalog-pagination.js';
import { isPublicArtistLink } from './public-resource.js';

export type ResourceKind = 'MUSIC_LINK' | 'SOCIAL' | 'CONTACT';
export type ResourceFilters = readonly (readonly [ResourceKind, boolean])[];

export interface PresenceCandidate extends CatalogPosition {
  // SQL knows the answer for ordinary links. Null requires URL validation.
  resourceMatch?: boolean | null;
}

export interface PublicArtistLink<Kind extends string> {
  kind: Kind;
  uri: string;
  label: string | null;
  sourceCode: string;
}

// Recognize a subset of public URLs in SQL. Node's URL parser remains
// authoritative for other authorities, including IDNs, IPs and ports.
const domainLabel = '[A-Za-z0-9]+(-[A-Za-z0-9]+)*';
const ordinaryHttps = `^[Hh][Tt][Tt][Pp][Ss]://(${domainLabel}\\.)*[A-Za-z][A-Za-z0-9]*(-[A-Za-z0-9]+)*([/?#]|$)`;
const ordinaryMailto =
  '^[Mm][Aa][Ii][Ll][Tt][Oo]:[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+$';

export function resourceFiltersSql(filters: ResourceFilters): Prisma.Sql {
  if (!filters.length) return Prisma.sql`TRUE`;
  return Prisma.join(
    filters.map(
      ([kind, present]) => Prisma.sql`(
      SELECT CASE max(CASE WHEN r.uri COLLATE "C" ~ ${ordinaryHttps}
           OR (r.kind = 'CONTACT' AND r.uri COLLATE "C" ~ ${ordinaryMailto})
           THEN 2 ELSE 1 END)
        WHEN 2 THEN TRUE WHEN 1 THEN NULL ELSE FALSE END
      FROM artist_resource r
      WHERE r.artist_id = a.id AND r.kind = ${kind}
    ) = ${present}`,
    ),
    ' AND ',
  );
}

export async function publicArtistLinks<Kind extends string>(
  tx: Prisma.TransactionClient,
  ids: number[],
  kinds: readonly Kind[],
): Promise<Map<number, PublicArtistLink<Kind>[]>> {
  const links = new Map<number, PublicArtistLink<Kind>[]>();
  if (!ids.length) return links;
  const rows = await tx.$queryRaw<
    (PublicArtistLink<Kind> & { artistId: number })[]
  >(
    Prisma.sql`
      SELECT DISTINCT ON (artist_id, kind, uri)
        artist_id AS "artistId", kind, uri, left(label, 256) AS label,
        source_code AS "sourceCode"
      FROM artist_resource
      WHERE artist_id = ANY(${ids}::integer[]) AND kind = ANY(${kinds}::text[])
      ORDER BY artist_id, kind, uri, source_code
    `,
  );
  for (const { artistId, ...link } of rows) {
    if (!isPublicArtistLink(link.uri, link.kind)) continue;
    const existing = links.get(artistId);
    if (existing) existing.push(link);
    else links.set(artistId, [link]);
  }
  return links;
}

async function matchingArtistIds(
  tx: Prisma.TransactionClient,
  ids: number[],
  filters: ResourceFilters,
): Promise<Set<number>> {
  const links = await publicArtistLinks(
    tx,
    ids,
    filters.map(([kind]) => kind),
  );
  return new Set(
    ids.filter((id) =>
      filters.every(
        ([kind, present]) =>
          (links.get(id)?.some((link) => link.kind === kind) ?? false) ===
          present,
      ),
    ),
  );
}

export async function readPresencePage<T extends PresenceCandidate>(
  tx: Prisma.TransactionClient,
  filters: ResourceFilters,
  after: CatalogPosition | undefined,
  take: number,
  fetch: (after: CatalogPosition | undefined, take: number) => Promise<T[]>,
): Promise<T[]> {
  if (!filters.length) return fetch(after, take);
  const matches: T[] = [];
  let batchSize = take;
  while (matches.length < take) {
    const rows = await fetch(after, batchSize);
    const uncertain = rows.filter((row) => row.resourceMatch === null);
    const valid = await matchingArtistIds(
      tx,
      uncertain.map(({ id }) => id),
      filters,
    );
    matches.push(
      ...rows.filter((row) => row.resourceMatch === true || valid.has(row.id)),
    );
    if (rows.length < batchSize) break;
    after = rows.at(-1);
    // Refill in batches even on small requested pages of atypical URLs.
    batchSize = Math.max(take, 64);
  }
  return matches.slice(0, take);
}

export function presenceCount(
  from: Prisma.Sql,
  filters: ResourceFilters,
): Prisma.Sql {
  if (!filters.length)
    return Prisma.sql`SELECT count(*)::integer AS total ${from}`;
  return Prisma.sql`
    SELECT count(*) FILTER (WHERE matched)::integer AS total,
      array_agg(id) FILTER (WHERE matched IS NULL) AS uncertain
    FROM (SELECT a.id, (${resourceFiltersSql(filters)}) AS matched ${from}) candidates
  `;
}

export async function countPresence(
  tx: Prisma.TransactionClient,
  sql: Prisma.Sql,
  filters: ResourceFilters,
): Promise<number> {
  const [{ total, uncertain }] = await tx.$queryRaw<
    {
      total: number;
      uncertain?: number[] | null;
    }[]
  >(sql);
  let count = total;
  const batchSize = 256;
  for (
    let offset = 0;
    uncertain && offset < uncertain.length;
    offset += batchSize
  ) {
    count += (
      await matchingArtistIds(
        tx,
        uncertain.slice(offset, offset + batchSize),
        filters,
      )
    ).size;
  }
  return count;
}
