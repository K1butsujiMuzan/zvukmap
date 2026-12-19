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

function resourceState(kind: ResourceKind) {
  const mailto =
    kind === 'CONTACT'
      ? Prisma.sql`OR r.uri COLLATE "C" ~ ${ordinaryMailto}`
      : Prisma.empty;
  return Prisma.sql`CASE max(CASE WHEN r.uri COLLATE "C" ~ ${ordinaryHttps}
    ${mailto} THEN 2 ELSE 1 END)
    WHEN 2 THEN TRUE WHEN 1 THEN NULL ELSE FALSE END`;
}

export function resourceFiltersSql(filters: ResourceFilters): Prisma.Sql {
  if (!filters.length) return Prisma.sql`TRUE`;
  return Prisma.join(
    filters.map((filter) => resourceMatch(filter)),
    ' AND ',
  );
}

function resourceMatch(
  [kind, present]: ResourceFilters[number],
  indexed = false,
): Prisma.Sql {
  return indexed && kind !== 'CONTACT'
    ? Prisma.sql`(
        CASE WHEN EXISTS (SELECT FROM artist_resource WHERE artist_id = a.id AND kind = ${kind} AND ${indexedHttps}) THEN TRUE
             WHEN EXISTS (SELECT FROM artist_resource WHERE artist_id = a.id AND kind = ${kind} AND NOT (${indexedHttps})) THEN NULL
             ELSE FALSE END
      ) = ${present}`
    : Prisma.sql`(
      SELECT ${resourceState(kind)}
      FROM artist_resource r
      WHERE r.artist_id = a.id AND r.kind = ${kind}
    ) = ${present}`;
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

// Static literal matches the two partial indexes even in a generic plan.
// No request data is interpolated into this expression.
const indexedHttps = Prisma.raw(`uri COLLATE "C" ~ '${ordinaryHttps}'`);

function globalResources(kind: ResourceKind) {
  if (kind === 'CONTACT')
    return Prisma.sql`SELECT r.artist_id AS id, ${resourceState(kind)} AS present
      FROM artist_resource r WHERE r.kind = ${kind} GROUP BY r.artist_id`;
  // Ordinary links win over uncertain links for the same artist.
  // Probe the credit index in artist order, not hash aggregate output order.
  return Prisma.sql`
    SELECT artist_id AS id, bool_or(present) AS present FROM (
      SELECT DISTINCT artist_id, TRUE AS present FROM artist_resource
        WHERE kind = ${kind} AND ${indexedHttps}
      UNION ALL
      SELECT DISTINCT artist_id, NULL::boolean AS present FROM artist_resource
        WHERE kind = ${kind} AND NOT (${indexedHttps})
    ) links GROUP BY artist_id ORDER BY artist_id`;
}

export function presenceCount(
  from: Prisma.Sql,
  filters: ResourceFilters,
  globalWhere?: Prisma.Sql,
): Prisma.Sql {
  if (!filters.length)
    return Prisma.sql`SELECT count(*)::integer AS total ${from}`;
  // A positive global filter can start from resources (FK to artist).
  // Keep the indexed candidate set for local or otherwise selective queries.
  const required = filters.find(([, present]) => present);
  const kinds = filters.map(([kind]) => kind);
  const states = (primary?: ResourceKind) =>
    Prisma.sql`ARRAY[${Prisma.join(
      filters.map((filter) =>
        filter[0] === primary
          ? Prisma.sql`a.present`
          : resourceMatch(filter, true),
      ),
    )}]::boolean[]`;
  const negativeMusic =
    globalWhere &&
    filters.length === 1 &&
    filters[0][0] === 'MUSIC_LINK' &&
    !required;
  const candidates = negativeMusic
    ? Prisma.sql`SELECT a.id, ARRAY[CASE WHEN music.id IS NULL THEN TRUE ELSE NOT music.present END] AS states
        FROM (SELECT a.id ${from}) a LEFT JOIN (${globalResources('MUSIC_LINK')}) music USING (id)`
    : globalWhere && required
      ? Prisma.sql`SELECT a.id, ${states(required[0])} AS states
        FROM (${globalResources(required[0])}) a ${globalWhere}`
      : Prisma.sql`SELECT a.id, ${states()} AS states ${from}`;
  // Evaluate each state once. Fetch URLs only for kinds SQL could not decide.
  return Prisma.sql`
    SELECT counts.total, counts.id, counts.unknown, links.kind, links.uri
    FROM (
      SELECT count(*) FILTER (WHERE unknown IS NULL)::integer AS total,
        CASE WHEN unknown IS NOT NULL THEN id END AS id, unknown
      FROM (
        SELECT id, CASE WHEN array_position(states, NULL) IS NOT NULL THEN
          ARRAY(SELECT kind FROM unnest(${kinds}::text[]) WITH ORDINALITY AS k(kind, ord)
                WHERE states[ord::integer] IS NULL)
        END AS unknown
        FROM (${candidates} OFFSET 0) evaluated
        WHERE array_position(states, FALSE) IS NULL
        OFFSET 0
      ) unresolved
      GROUP BY 2, 3
      OFFSET 0
    ) counts
    LEFT JOIN LATERAL (
      SELECT DISTINCT kind, uri FROM artist_resource
      WHERE artist_id = counts.id AND kind = ANY(counts.unknown)
    ) links ON TRUE
    ORDER BY counts.id
  `;
}

export async function countPresence(
  tx: Prisma.TransactionClient,
  sql: Prisma.Sql,
  filters: ResourceFilters,
): Promise<number> {
  if (!filters.length) {
    const [row] = await tx.$queryRaw<{ total: number }[]>(sql);
    return row.total;
  }
  type Row = {
    total: number;
    id: number | null;
    unknown: ResourceKind[] | null;
    kind: ResourceKind | null;
    uri: string | null;
  };
  let count = 0;
  let current: number | null = null;
  let unknownKinds: ResourceKind[] = [];
  const published = new Set<ResourceKind>();
  const finishArtist = () => {
    if (
      current !== null &&
      filters.every(
        ([kind, present]) =>
          !unknownKinds.includes(kind) || published.has(kind) === present,
      )
    )
      count++;
    published.clear();
  };
  const batchSize = 512;
  const consume = (rows: Row[]) => {
    for (const { id, total, unknown, kind, uri } of rows) {
      count += total;
      if (current !== id) {
        finishArtist();
        current = id;
        unknownKinds = unknown ?? [];
      }
      if (kind && uri && !published.has(kind) && isPublicArtistLink(uri, kind))
        published.add(kind);
    }
  };
  // Stream once even when many atypical URLs require Node validation.
  await tx.$executeRaw(
    Prisma.sql`DECLARE presence_links NO SCROLL CURSOR FOR ${sql}`,
  );
  for (;;) {
    const rows = await tx.$queryRaw<Row[]>(
      Prisma.sql`FETCH FORWARD ${Prisma.raw(String(batchSize))} FROM presence_links`,
    );
    consume(rows);
    if (rows.length < batchSize) break;
  }
  finishArtist();
  await tx.$executeRaw`CLOSE presence_links`;
  return count;
}
