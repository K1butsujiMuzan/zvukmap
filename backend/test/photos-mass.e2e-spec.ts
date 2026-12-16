import { randomUUID, randomInt } from 'node:crypto';
import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { mass, type MassOptions } from '../src/importer/photos/mass.js';
import { getTestDatabaseUrl } from './e2e-database.js';

it('snapshots direct IDs, resumes an interrupted batch, skips existing images and retains Wikimedia misses', async () => {
  const url = getTestDatabaseUrl();
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  const dir = await mkdtemp(join(tmpdir(), 'photos-'));
  const priority = join(dir, 'ids.txt'),
    file = join(dir, 'artist.jsonl');
  try {
    const sourceCode = 'musicbrainz',
      observedAt = new Date();
    await db.dataSource.createMany({
      data: [{ code: sourceCode, name: 'MusicBrainz' }],
      skipDuplicates: true,
    });
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    const qids = ids.map(() => 'Q9' + randomInt(100000000, 999999999));
    const artists: number[] = [];
    for (const id of ids) {
      const artist = await db.artist.create({
        data: { name: 'Fixture ' + id, nameKey: id, sourceCode, observedAt },
      });
      artists.push(artist.id);
      await db.artistExternalId.create({
        data: {
          sourceCode,
          observedAt,
          confirmedAt: observedAt,
          method: 'NATIVE_ID',
          externalId: id,
          namespace: 'artist_mbid',
          artistId: artist.id,
          evidenceRef: 'fixture',
        },
      });
    }
    await writeFile(priority, ids.join('\n'));
    await writeFile(
      file,
      ids
        .map((id, i) =>
          JSON.stringify({
            id,
            relations: [
              {
                type: 'wikidata',
                url: { resource: 'https://www.wikidata.org/wiki/' + qids[i] },
              },
            ],
          }),
        )
        .join('\n') + '\n',
    );
    const opts: MassOptions = {
      actionApi: true,
      apply: true,
      limit: 1,
      batch: 2,
      seconds: 30,
      interval: 1,
      maxRequests: 10,
      priority,
      file,
    };
    const signal = new AbortController().signal;
    const seen: string[] = [];
    const send: typeof fetch = async (input) => {
      const u = new URL(input instanceof Request ? input.url : input);
      if (u.hostname === 'commons.wikimedia.org') {
        return Response.json({
          query: {
            pages: [
              {
                title: 'File:Artist.jpg',
                imageinfo: [
                  {
                    thumbwidth: 1000,
                    width: 1200,
                    height: 1400,
                    mime: 'image/jpeg',
                    thumburl:
                      'https://upload.wikimedia.org/wikipedia/commons/thumb/a/Artist.jpg',
                    descriptionurl:
                      'https://commons.wikimedia.org/wiki/File:Artist.jpg',
                    extmetadata: {
                      Artist: { value: 'Fixture' },
                      LicenseShortName: { value: 'CC0' },
                    },
                  },
                ],
              },
            ],
          },
        });
      }
      const group = u.searchParams.get('ids')!.split('|');
      seen.push(...group);
      const claim = (value: string) => ({
        rank: 'normal',
        mainsnak: { snaktype: 'value', datavalue: { value } },
      });
      return Response.json({
        entities: Object.fromEntries(
          group.map((id) => [
            id,
            {
              id,
              claims: {
                P434: [claim(ids[qids.indexOf(id)])],
                P18: id === qids[1] ? [] : [claim('Artist.jpg')],
              },
            },
          ]),
        ),
      });
    };
    const count = () =>
      db.artistResource.count({
        where: { artistId: { in: artists }, kind: 'IMAGE' },
      });
    expect(
      await mass(url, { ...opts, apply: false }, signal, send),
    ).toMatchObject({ counters: { images: 1 } });
    expect(await count()).toBe(0);
    seen.length = 0;
    const first = await mass(url, opts, signal, send);
    expect(first).toMatchObject({
      cursor: { position: 1 },
      state: 'PAUSED',
      counters: { images: 1 },
    });
    if (!('runId' in first) || !first.runId) throw Error('NO_RUN');
    const [snapshot] = await db.$queryRaw<
      { uniqueIds: number; positions: number; ordered: boolean }[]
    >`
    WITH entries AS (
      SELECT ordinal,n,(entry->>'id')::int id,(entry->>'tier')::int tier
      FROM import_scope CROSS JOIN LATERAL jsonb_array_elements(cursor->'items') WITH ORDINALITY t(entry,n)
      WHERE run_id=${first.runId} AND ordinal>1
    )
    SELECT count(DISTINCT id)::int "uniqueIds",count(*)::int positions,
      bool_and(tier>=previous AND (ordinal-2)*200+n=pos) ordered
    FROM (SELECT *,lag(tier,1,1) OVER w previous,row_number() OVER w pos FROM entries WINDOW w AS (ORDER BY ordinal,n)) ranked`;
    expect(snapshot.ordered).toBe(true);
    expect(snapshot.uniqueIds).toBe(snapshot.positions);
    expect(first).toMatchObject({ cursor: { total: snapshot.positions } });
    const resume = {
      ...opts,
      priority: undefined,
      file: undefined,
      resume: first.runId,
      limit: 2,
    };
    const interrupted = new AbortController();
    const pause = await mass(url, resume, interrupted.signal, async () => {
      interrupted.abort();
      throw Error('STOP');
    });
    expect(pause).toMatchObject({
      cursor: { position: 1 },
      stopCode: 'SIGNAL',
    });
    const throttled = await mass(
      url,
      { ...resume, maxRequests: 1 },
      signal,
      async () =>
        new Response(null, { status: 429, headers: { 'retry-after': '5' } }),
    );
    expect(throttled).toMatchObject({
      cursor: { position: 1 },
      counters: { temporaryErrors: 1, processed: 1 },
      state: 'PAUSED',
    });
    expect(await mass(url, resume, signal, send)).toMatchObject({
      errors: ['RETRY_LATER'],
    });
    await new Promise((resolve) => setTimeout(resolve, 5100));
    expect(await mass(url, resume, signal, send)).toMatchObject({
      cursor: { position: 3 },
      counters: { images: 2, processed: 3, no_eligible_p18: 1 },
    });
    expect(seen).toEqual(qids);
    expect(await count()).toBe(2);
    seen.length = 0;
    expect(
      await mass(url, { ...opts, apply: false }, signal, send),
    ).toMatchObject({ counters: { images: 0, no_eligible_p18: 1 } });
    expect(seen).toEqual([qids[1]]);
    expect(await count()).toBe(2);
  } finally {
    await db.$disconnect();
    await unlink(priority);
    await unlink(file);
    await rmdir(dir);
  }
}, 60000);
