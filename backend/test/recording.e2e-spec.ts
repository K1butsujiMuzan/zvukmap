import { randomUUID } from 'node:crypto';
import { writeFile, mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { withWriter } from '../src/importer/session.js';
import {
  importRecordings,
  loadRecordings,
} from '../src/importer/musicbrainz/recording-run.js';
import { parseRecording } from '../src/importer/musicbrainz/recording.js';
import { writeRecordings } from '../src/importer/musicbrainz/recording-writer.js';
import { saveRecordings } from '../src/importer/musicbrainz/recording-batch.js';
import { getTestDatabaseUrl, deployTestMigrations } from './e2e-database.js';

const url = getTestDatabaseUrl();
const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: url }),
});
const a = randomUUID(),
  b = randomUUID(),
  missing = randomUUID();
const fact = { sourceCode: 'musicbrainz', observedAt: new Date() };
let dir: string, file: string;
function line(ids: string[], id: string = randomUUID(), video = false) {
  return JSON.stringify({
    id,
    title: 'Same',
    video,
    isrcs: ['USAT20003751'],
    'artist-credit': ids.map((id) => ({ artist: { id, name: 'Same' } })),
  });
}
const options = () => ({
  file,
  maxLines: null as number | null,
  batch: 3,
  limit: 100,
  countries: [] as string[],
  timestamp: '2026-01-01T00:00:00Z',
});
const run = (input: ReturnType<typeof options> | number) =>
  importRecordings(url, input, new AbortController().signal, () => {});
beforeAll(async () => {
  deployTestMigrations();
  dir = await mkdtemp(join(tmpdir(), 'mb-recording-'));
  file = join(dir, 'recordings.jsonl');
  await db.dataSource.upsert({
    where: { code: 'musicbrainz' },
    create: { code: 'musicbrainz', name: 'MusicBrainz' },
    update: {},
  });
  const country = await db.geoArea.upsert({
    where: { isoAlpha2: 'XZ' },
    create: {
      ...fact,
      kind: 'COUNTRY',
      mapId: 'XZ',
      isoAlpha2: 'XZ',
      name: 'Test',
    },
    update: {},
  });
  for (const id of [a, b]) {
    const artist = await db.artist.create({
      data: { ...fact, name: 'Same', nameKey: 'same' },
    });
    await db.artistExternalId.create({
      data: {
        ...fact,
        artistId: artist.id,
        externalId: id,
        namespace: 'artist_mbid',
        method: 'NATIVE_ID',
        confirmedAt: new Date(),
        evidenceRef: id,
      },
    });
    if (id === a)
      await db.artistGeo.create({
        data: {
          ...fact,
          artistId: artist.id,
          areaId: country.id,
          kind: 'ASSOCIATED_AREA',
          evidenceKey: id,
          evidenceRef: id,
        },
      });
  }
}, 30000);
afterAll(async () => {
  await db.$disconnect();
  if (file) {
    await unlink(file).catch(() => {});
    await rmdir(dir);
  }
});

it('writes standalone facts without artists, merges, preserves conflicts and rolls back', async () => {
  const mbid = randomUUID(),
    other = randomUUID();
  const artists = (
    await db.artistExternalId.findMany({
      where: { externalId: { in: [a, b] } },
    })
  ).map((x) => x.artistId);
  const base = { mbid, title: 'Same', duration: null, artists: [], isrcs: [] };
  await expect(
    db.$transaction(async (tx) => {
      const write = (rows: Parameters<typeof writeRecordings>[1]) =>
        writeRecordings(tx, rows, new Date());
      const first = await write([base]);
      const id = first.ids.get(mbid);
      expect(id).toBeTypeOf('number');
      const facts = artists.map((x, i) => ({
        ...base,
        artists: [x],
        duration: 123,
        isrcs: [i ? 'USAT20003751' : 'USAT20003752'],
      }));
      const next = await write([...facts, { ...facts[0], mbid: other }]);
      expect(next.ids.get(mbid)).toBe(id);
      expect(next.ids.get(other)).not.toBe(id);
      expect(next.stats).toMatchObject({
        updated: 1,
        inserted: 1,
        creditsInserted: 3,
        isrcInserted: 3,
      });
      const repeat = await write([
        ...facts,
        { ...base, title: 'Other', duration: 456 },
      ]);
      expect(repeat.ids.get(mbid)).toBe(id);
      expect(repeat.stats.repeated).toBe(3);
      expect(repeat.conflicts).toHaveLength(2);
      expect(await tx.recording.findUnique({ where: { id } })).toMatchObject({
        title: 'Same',
        durationMs: 123,
      });
      throw new Error('ROLLBACK_TEST');
    }),
  ).rejects.toThrow('ROLLBACK_TEST');
  expect(
    await db.recordingExternalId.count({ where: { externalId: mbid } }),
  ).toBe(0);
});
it('resumes with bounded issues, preserves co-credits and stops at max-lines', async () => {
  const mbid = randomUUID();
  const data = [
    ...Array<string>(8).fill(line([missing])),
    line([a], randomUUID(), true),
    line([b]),
    line([a, b, a, missing], mbid),
    line([a], mbid),
    line([a]),
  ];
  await writeFile(file, data.join('\n'));
  const cfg = { ...options(), countries: ['XZ'], maxLines: 12 };
  const ctrl = new AbortController();
  let id = 0;
  await expect(
    importRecordings(
      url,
      cfg,
      ctrl.signal,
      (v) => {
        id = v;
      },
      () => ctrl.abort(),
    ),
  ).rejects.toThrow();
  const result = await run(id);
  expect(result).toMatchObject({
    stopCode: 'MAX_LINES',
    maxLines: 12,
    counters: {
      processed: 12,
      selected: 2,
      inserted: 1,
      repeated: 1,
      creditsInserted: 2,
      isrcInserted: 1,
      video: 1,
      partialMatches: 1,
      missingArtistCredits: 9,
      duplicateCredits: 1,
      withoutLocalArtists: 8,
      countryFiltered: 1,
    },
  });
  for (const code of ['MISSING_ARTIST', 'NO_LOCAL_ARTISTS'])
    expect(await db.importIssue.count({ where: { runId: id, code } })).toBe(5);
  expect((await run(cfg)).counters).toMatchObject({
    inserted: 0,
    repeated: 2,
    creditsInserted: 0,
    isrcInserted: 0,
  });
  expect(await run({ ...cfg, limit: 1 })).toMatchObject({
    stopCode: 'LIMIT',
    counters: { processed: 11 },
  });
}, 20000);
it('locks, rolls back a whole batch, checks input and resumes at committed line', async () => {
  const mbid = randomUUID(),
    second = line([b], mbid);
  const data = line([a]) + '\n' + second;
  await writeFile(file, data);
  const cfg = { ...options(), batch: 1 };
  await withWriter(url, async () => {
    await expect(run(cfg)).rejects.toThrow('WRITER_BUSY');
  });
  const ctrl = new AbortController();
  let id = 0;
  await expect(
    importRecordings(
      url,
      cfg,
      ctrl.signal,
      (v) => {
        id = v;
      },
      () => ctrl.abort(),
    ),
  ).rejects.toThrow();
  const paused = await loadRecordings(db, id);
  expect(paused).toMatchObject({
    state: 'PAUSED',
    counters: { processed: 1, inserted: 1 },
  });
  await expect(
    withWriter(url, async (write) =>
      write(async (tx) => {
        await saveRecordings(
          tx,
          id,
          paused.counters,
          [parseRecording(second)],
          paused.params,
        );
        throw new Error('ROLLBACK_TEST');
      }),
    ),
  ).rejects.toThrow('ROLLBACK_TEST');
  expect(await loadRecordings(db, id)).toEqual(paused);
  expect(
    await db.recordingExternalId.count({ where: { externalId: mbid } }),
  ).toBe(0);
  await writeFile(file, data + ' ');
  await expect(run(id)).rejects.toThrow('INPUT_CHANGED');
  await writeFile(file, data);
  expect((await run(id)).counters).toMatchObject({
    processed: 2,
    inserted: 2,
    creditsInserted: 2,
  });
  await expect(run(id)).rejects.toThrow('NOT_RESUMABLE');
}, 20000);
