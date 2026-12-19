import { Prisma } from '../../generated/prisma/client.js';
import { lines } from '../musicbrainz/input.js';
import type { Tx } from '../session.js';
import { z } from 'zod';

export const namespace = 'artist_qid';
export type Candidate = {
  artistId: number;
  mbid: string;
  country: string | null;
  stored: string | null;
};
export type Options = {
  file?: string;
  scan: number;
  offset?: number;
  countries: string[];
  limit: number;
  after: number;
  apply: boolean;
};
export const validQid = /^Q[1-9]\d{0,14}$/;
const artist = z.object({
  id: z.uuid(),
  relations: z.array(z.unknown()).optional(),
});
const relation = z.object({
  type: z.literal('wikidata'),
  ended: z.boolean().nullable().optional(),
  url: z.object({ resource: z.string() }),
});
export class Links {
  forward = new Map<string, Set<string>>();
  reverse = new Map<string, Set<string>>();
  add(mbid: string, qid: string) {
    const ids = this.forward.get(mbid) ?? new Set<string>();
    const owners = this.reverse.get(qid) ?? new Set<string>();
    this.forward.set(mbid, ids.add(qid));
    this.reverse.set(qid, owners.add(mbid));
  }
  resolve(mbid: string) {
    const ids = this.forward.get(mbid);
    if (!ids) return 'unmatched';
    if (ids.size !== 1) return 'multiple_qids';
    const [id] = ids;
    if (!validQid.test(id)) return 'invalid_qid';
    return this.reverse.get(id)?.size === 1 ? id : 'multiple_mbids';
  }
}

export function parseArtist(line: string) {
  const row = artist.parse(JSON.parse(line));
  const qids: string[] = [];
  for (const raw of row.relations ?? []) {
    const r = relation.safeParse(raw);
    if (!r.success || r.data.ended) continue;
    qids.push(
      /^https?:\/\/(?:www\.)?wikidata\.org\/(?:wiki|entity)\/(Q[1-9]\d{0,14})\/?$/.exec(
        r.data.url.resource,
      )?.[1] ?? '',
    );
  }
  return { mbid: row.id.toLowerCase(), qids };
}
export async function scanDump(options: Options, links: Links) {
  const ids = new Set<string>();
  let offset = options.offset ?? 0;
  let scanned = 0,
    invalid = 0;
  if (options.file) {
    for await (const line of lines(
      options.file,
      new AbortController().signal,
    )) {
      if (offset > 0) {
        offset--;
        continue;
      }
      scanned++;
      try {
        const { mbid, qids } = parseArtist(line ?? '');
        ids.add(mbid);
        for (const id of qids) links.add(mbid, id);
      } catch {
        invalid++;
      }
      if (scanned >= options.scan) break;
    }
  }
  return { ids: [...ids], scanned, invalid };
}

export async function candidates(tx: Tx, options: Options, ids: string[]) {
  const countries = options.countries;
  return tx.$queryRaw<Candidate[]>(Prisma.sql`
 WITH eligible AS (
 SELECT m.artist_id AS "artistId",m.external_id mbid,q.external_id stored,
 geo.country, geo.confirmed
 FROM artist_external_id m
 LEFT JOIN artist_external_id q ON q.artist_id=m.artist_id AND q.namespace=${namespace} AND q.source_code='wikidata'
 LEFT JOIN LATERAL (
 SELECT coalesce(c.iso_alpha2,a.iso_alpha2) country,true confirmed
 FROM artist_geo g JOIN geo_area a ON a.id=g.area_id LEFT JOIN geo_area c ON c.id=a.country_id
 WHERE g.artist_id=m.artist_id
 ${countries.length ? Prisma.sql`AND coalesce(c.iso_alpha2,a.iso_alpha2)=ANY(${countries}::text[])` : Prisma.empty}
 ORDER BY country LIMIT 1
 ) geo ON true
 WHERE m.namespace='artist_mbid' AND m.source_code='musicbrainz' AND m.artist_id>${options.after}
 ${options.file ? Prisma.sql`AND m.external_id=ANY(${ids}::text[])` : Prisma.empty}
 ${countries.length ? Prisma.sql`AND geo.confirmed` : Prisma.empty}
 AND NOT EXISTS (SELECT FROM artist_resource r WHERE r.artist_id=m.artist_id AND r.kind='IMAGE')
 )
 SELECT "artistId",mbid,country,stored FROM eligible
 ORDER BY confirmed DESC NULLS LAST, ${countries.length ? Prisma.sql`row_number() over (partition by country order by "artistId"),` : Prisma.empty} "artistId"
 LIMIT ${options.limit}
 `);
}

// Recheck both directions against committed identities inside the writer lock.
export async function conflicts(tx: Tx, rows: (Candidate & { qid: string })[]) {
  const bad = new Set<number>();
  if (!rows.length) return bad;
  const saved = await tx.artistExternalId.findMany({
    where: {
      OR: [
        {
          artistId: { in: rows.map((r) => r.artistId) },
          namespace: { in: [namespace, 'artist_mbid'] },
        },
        { namespace, externalId: { in: rows.map((r) => r.qid) } },
      ],
    },
    select: {
      artistId: true,
      namespace: true,
      externalId: true,
      sourceCode: true,
    },
  });
  for (const row of rows) {
    const own = saved.filter((s) => s.artistId === row.artistId);
    if (
      !own.some(
        (s) =>
          s.namespace === 'artist_mbid' &&
          s.sourceCode === 'musicbrainz' &&
          s.externalId === row.mbid,
      ) ||
      own.some(
        (s) =>
          s.externalId !== (s.namespace === namespace ? row.qid : row.mbid),
      ) ||
      saved.some(
        (s) =>
          s.namespace === namespace &&
          s.externalId === row.qid &&
          s.artistId !== row.artistId,
      )
    )
      bad.add(row.artistId);
  }
  return bad;
}
