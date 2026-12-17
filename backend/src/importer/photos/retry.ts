import { z } from 'zod';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { withWriter } from '../session.js';
import { current } from './mass.js';
import { processBatch } from './import.js';
import { item, pageSize, version } from './snapshot.js';
import { Wikimedia } from './wikimedia.js';

// Only visually reviewed Commons files. Recheck P180 and all normal MBID
// and rights constraints at execution. Never use general title matches.
const reviewed = new Map([
  ['Q4046107', 'Oxxxymiron photobw.jpg'],
  ['Q13476301', 'Anitta no Multishow em 2017 3.png'],
  ['Q13580495', 'BTS Permission to Dance On Stage Dec 1, 2021.jpg'],
  ['Q28843759', 'Concert de Rosalía al Palau Sant Jordi de Barcelona 02.jpg'],
]);
const small = new Set([
  'Nirvana around 1992.jpg',
  'Rihanna visits U.S. Embassy in Barbados 2024 (cropped).jpg',
]);
class Reviewed extends Wikimedia {
  override async entities(ids: string[], known?: Set<string>) {
    const entities = await super.entities(ids, known);
    for (const [id, entry] of entities) {
      const name = reviewed.get(id);
      if (name && (await this.confirmsDepiction(id, name)))
        entry.images.push({ name, preferred: false });
    }
    return entities;
  }
  override photos(names: string[]) {
    return super.photos(names, small);
  }
}

async function retry() {
  const runId = z.coerce.number().int().positive().parse(process.argv[2]);
  const mode = z.enum(['check', 'apply']).parse(process.argv[3]);
  const max = z.coerce
    .number()
    .int()
    .min(1)
    .max(250)
    .parse(process.argv[4] ?? 12);
  const api = new Reviewed(60, fetch, 2500);
  await withWriter(
    z.string().min(1).parse(process.env.DATABASE_URL),
    async (write, lost) => {
      const queue = await write(async (tx) => {
        const header = await tx.importScope.findUniqueOrThrow({
          where: { runId_ordinal: { runId, ordinal: 1 } },
          include: { run: true },
        });
        if (
          header.scopeKey !== 'photos' ||
          header.run.rulesVersion !== version ||
          header.run.state !== 'PAUSED'
        )
          throw Error('NOT_PAUSED');
        const { position } = z
          .object({ position: z.int().nonnegative() })
          .parse(header.cursor);
        // Only fully processed positions. Stored QIDs let us skip unmatched profiles.
        const items = await tx.$queryRaw<{ candidate: unknown }[]>`
    SELECT t.candidate FROM import_scope s CROSS JOIN LATERAL
    jsonb_array_elements(s.cursor->'items') WITH ORDINALITY t(candidate,num)
    WHERE s.run_id=${runId} AND s.ordinal BETWEEN 2 AND ${1+Math.ceil(position/pageSize)}
    AND (s.ordinal-2)*${pageSize}+t.num<=${position}
    AND NOT EXISTS (SELECT FROM artist_resource r WHERE r.artist_id=(t.candidate->>'id')::int AND r.kind='IMAGE')
    AND (t.candidate->>'tier'='1' OR EXISTS (SELECT FROM artist_external_id x WHERE x.artist_id=(t.candidate->>'id')::int AND x.namespace='artist_qid' AND x.source_code='wikidata'))
    ORDER BY s.ordinal,t.num LIMIT ${max}`;
        return items.map((x) => item.parse(x.candidate));
      });
      console.log({ runId, mode, queued: queue.length });
      for (let offset = 0; offset < queue.length; offset += 20) {
        lost.throwIfAborted();
        const { rows, links } = await write((tx) =>
          current(tx, queue.slice(offset, offset + 20)),
        );
        if (!rows.length) continue;
        // Keep HTTP outside transactions while retaining the shared writer lock.
        const result = await processBatch(
          db,
          rows,
          links,
          api,
          mode === 'apply',
          async (persist, report) => {
            if (!report.errors.length) await write(persist);
          },
        );
        console.log(
          JSON.stringify({
            offset,
            images: result.images,
            errors: result.errors,
            skips: result.skips,
            licenses: result.licenses,
          }),
        );
        if (result.errors.length) throw Error('RETRY_BATCH_FAILED');
      }
    },
  );
}

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
retry()
  .catch((e: unknown) => {
    console.error(
      e instanceof Error && /^[A-Z_]+$/.test(e.message)
        ? e.message
        : 'RETRY_FAILED',
    );
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
