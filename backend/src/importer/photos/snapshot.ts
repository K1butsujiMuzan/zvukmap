import { readFile, stat } from 'node:fs/promises';
import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.js';
import { lines, identity } from '../musicbrainz/input.js';
import type { Tx } from '../session.js';
import { parseArtist } from './identity.js';

export type Write = <T>(
  fn: (tx: Tx) => Promise<T>,
  timeout?: number,
) => Promise<T>;
export const version = 'wikimedia-photos-v1';
export const pageSize = 200;
export const item = z.object({
  id: z.number().int().positive(),
  mbid: z.uuid(),
  tier: z.number().int().min(1).max(3),
  direct: z.string().nullable(),
});
export type Item = z.infer<typeof item>;

export async function priority(path = 'data/photo-priority.txt') {
  if ((await stat(path)).size > 1000000) throw Error('PRIORITY_TOO_LARGE');
  const ids = (await readFile(path, 'utf8'))
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => z.uuid().parse(line.split('|')[0].trim()).toLowerCase());
  return z
    .array(z.uuid())
    .min(1)
    .max(10000)
    .parse([...new Set(ids)]);
}

// Session-local staging only. No catalog changes or open transaction while reading the archive.
async function stage(
  write: Write,
  file: string | undefined,
  signal: AbortSignal,
) {
  await write(
    (tx) => tx.$executeRaw`CREATE TEMP TABLE photo_links(mbid text, qid text)`,
  );
  let scanned = 0,
    invalid = 0,
    direct = 0;
  const before = file ? await identity(file) : null;
  if (file) {
    let buffer: { mbid: string; qid: string }[] = [];
    async function flush() {
      if (!buffer.length) return;
      await write(
        (tx) =>
          tx.$executeRaw`INSERT INTO pg_temp.photo_links SELECT * FROM jsonb_to_recordset(${JSON.stringify(buffer)}::jsonb) AS t(mbid text,qid text)`,
      );
      buffer = [];
    }
    for await (const line of lines(file, signal)) {
      signal.throwIfAborted();
      scanned++;
      if (scanned % 100000 === 0)
        console.log(
          JSON.stringify({ stage: 'dump', scanned, direct, invalid }),
        );
      try {
        const { mbid, qids } = parseArtist(line ?? '');
        for (const qid of qids) {
          buffer.push({ mbid, qid });
          direct++;
        }
      } catch {
        invalid++;
      }
      if (buffer.length >= 2000) await flush();
    }
    await flush();
    if (before !== (await identity(file))) throw Error('INPUT_CHANGED');
    if (!scanned || invalid === scanned) throw Error('INVALID_DUMP');
    await write((tx) => tx.$executeRaw`ANALYZE pg_temp.photo_links`);
  }
  return { scanned, invalid, direct, before };
}

const russian = Prisma.sql`SELECT DISTINCT g.artist_id FROM artist_geo g JOIN geo_area a ON a.id=g.area_id LEFT JOIN geo_area c ON c.id=a.country_id WHERE coalesce(c.iso_alpha2,a.iso_alpha2)='RU'`;

export async function coverage(db: Tx, ids: string[]) {
  return db.$queryRaw<
    { segment: string; total: number; images: number; percent: number | null }[]
  >(Prisma.sql`
 WITH flags AS (
 SELECT a.id, r.artist_id IS NOT NULL ru, p.artist_id IS NOT NULL priority, i.artist_id IS NOT NULL image
 FROM artist a LEFT JOIN (${russian}) r ON r.artist_id=a.id
 LEFT JOIN (SELECT DISTINCT artist_id FROM artist_external_id WHERE namespace='artist_mbid' AND source_code='musicbrainz' AND external_id=ANY(${ids}::text[])) p ON p.artist_id=a.id
 LEFT JOIN (SELECT DISTINCT artist_id FROM artist_resource WHERE kind='IMAGE') i ON i.artist_id=a.id)
 SELECT segment,count(f.id)::int total,count(f.id) FILTER(WHERE image)::int images,
 round(100.0*count(f.id) FILTER(WHERE image)/nullif(count(f.id),0),2)::float8 percent
 FROM (VALUES ('global'),('RU'),('priority')) s(segment)
 LEFT JOIN flags f ON CASE s.segment WHEN 'global' THEN true WHEN 'RU' THEN f.ru ELSE f.priority END GROUP BY segment`);
}

export async function prepare(
  write: Write,
  ids: string[],
  file: string | undefined,
  signal: AbortSignal,
  preview?: number,
) {
  const dump = await stage(write, file, signal);
  signal.throwIfAborted();
  const ranked = Prisma.sql`
 WITH links AS (
 SELECT mbid, CASE WHEN count(*)=1 AND max(owners)=1 THEN min(qid) ELSE '' END direct
 FROM (SELECT mbid,qid,count(*) OVER(PARTITION BY qid) owners FROM (SELECT DISTINCT mbid,qid FROM pg_temp.photo_links) d) x GROUP BY mbid
 ), eligible AS (
 SELECT m.artist_id id,m.mbid,l.direct,
 CASE WHEN m.mbid=ANY(${ids}::text[]) THEN 1 WHEN ru.artist_id IS NOT NULL THEN 2 ELSE 3 END tier,
 coalesce(rec.n,0)+coalesce(alb.n,0) score
 FROM (SELECT artist_id,min(external_id) mbid FROM artist_external_id WHERE source_code='musicbrainz' AND namespace='artist_mbid' GROUP BY artist_id HAVING count(*)=1) m
 LEFT JOIN links l ON l.mbid=m.mbid
 LEFT JOIN (${russian}) ru USING(artist_id)
 LEFT JOIN (SELECT artist_id,count(*) n FROM recording_artist GROUP BY artist_id) rec USING(artist_id)
 LEFT JOIN (SELECT artist_id,count(*) n FROM release_group_artist GROUP BY artist_id) alb USING(artist_id)
 WHERE NOT EXISTS(SELECT FROM artist_resource i WHERE i.artist_id=m.artist_id AND i.kind='IMAGE')
 )
 SELECT id,mbid,direct,tier,row_number() OVER(ORDER BY tier,score DESC,id) pos FROM eligible`;
  return write(async (tx) => {
    await tx.$executeRaw`SET LOCAL statement_timeout='10min'`;
    await tx.$executeRaw`SET LOCAL max_parallel_workers_per_gather=0`;
    if (preview) {
      const rows = await tx.$queryRaw<Item[]>(
        Prisma.sql`SELECT id,mbid,direct,tier FROM (${ranked}) q ORDER BY pos LIMIT ${preview}`,
      );
      return { rows, runId: 0, dump };
    }
    await tx.dataSource.createMany({
      data: [
        {
          code: 'wikidata',
          name: 'Wikidata',
          homeUrl: 'https://www.wikidata.org/',
        },
      ],
      skipDuplicates: true,
    });
    const now = new Date();
    const run = await tx.importRun.create({
      data: {
        kind: 'ENRICHMENT',
        rulesVersion: version,
        state: 'RUNNING',
        params: { ids, dump },
        createdAt: now,
        startedAt: now,
        updatedAt: now,
      },
    });
    // Immutable, bounded pages keep the ranking stable even if the catalog changes.
    await tx.$executeRaw(Prisma.sql`
 INSERT INTO import_scope(run_id,ordinal,scope_key,source_code,state,cursor,counters,updated_at)
 SELECT ${run.id},page+2,'photos/'||page,'wikidata','PENDING',
 jsonb_build_object('items',jsonb_agg(jsonb_build_object('id',id,'mbid',mbid,'tier',tier,'direct',direct) ORDER BY pos)), '{}'::jsonb,clock_timestamp()
 FROM (SELECT *,((pos-1)/${pageSize}::int)::int page FROM (${ranked}) q) pages GROUP BY page`);
    signal.throwIfAborted();
    const [summary] = await tx.$queryRaw<
      { total: number }[]
    >`SELECT coalesce(sum(jsonb_array_length(cursor->'items')),0)::int total FROM import_scope WHERE run_id=${run.id}`;
    await tx.importScope.create({
      data: {
        runId: run.id,
        ordinal: 1,
        scopeKey: 'photos',
        sourceCode: 'wikidata',
        state: 'RUNNING',
        cursor: { position: 0, total: summary.total, retryAt: 0 },
        counters: {},
      },
    });
    return { rows: [], runId: run.id, dump };
  }, 620000);
}
