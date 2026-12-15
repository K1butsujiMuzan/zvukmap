import { randomUUID } from 'node:crypto';
import { writeFile, mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { withWriter } from '../src/importer/session.js';
import {
  importGroups,
  loadGroups,
} from '../src/importer/musicbrainz/release-group-run.js';
import {
  parseGroup,
  various,
} from '../src/importer/musicbrainz/release-group.js';
import { saveGroups } from '../src/importer/musicbrainz/release-group-batch.js';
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
function line(ids: string[], id: string = randomUUID(), date = '2004-01') {
  return JSON.stringify({
    id,
    title: 'Same',
    'primary-type': 'Album',
    'secondary-types': ['Compilation'],
    'first-release-date': date,
    'artist-credit': ids.map((id) => ({ artist: { id, name: 'Same' } })),
  });
}
const options = () => ({
  file,
  batch: 3,
  limit: 100,
  countries: [] as string[],
  timestamp: '2026-01-01T00:00:00Z',
});
const run = (input: ReturnType<typeof options> | number) =>
  importGroups(url, input, new AbortController().signal, () => {});
beforeAll(async () => {
  deployTestMigrations();
  dir = await mkdtemp(join(tmpdir(), 'mb-group-'));
  file = join(dir, 'groups.jsonl');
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
it('filters by local geography, retains co-credits and caps samples independently of errors', async () => {
  const mbid = randomUUID();
  const count = await db.artist.count();
  await writeFile(
    file,
    [
      ...Array<string>(8).fill(line([missing])),
      ...Array<string>(7).fill('{'),
      line([various]),
      line([b]),
      line([a, b, a, missing, various], mbid),
      line([a], mbid),
      line([a]),
    ].join('\n'),
  );
  const cfg = { ...options(), countries: ['XZ'], limit: 2, batch: 5 };
  const result = await run(cfg);
  expect(result.counters).toMatchObject({
    processed: 19,
    selected: 2,
    inserted: 1,
    repeated: 1,
    creditsInserted: 2,
    invalid: 7,
    missingArtistCredits: 9,
    duplicateCredits: 2,
    withoutLocalArtists: 9,
    countryFiltered: 1,
    variousArtistsCredits: 2,
  });
  expect(await db.artist.count()).toBe(count);
  for (const [code, n] of [
    ['INVALID_JSON', 7],
    ['MISSING_ARTIST', 5],
    ['NO_LOCAL_ARTISTS', 5],
  ] as const)
    expect(
      await db.importIssue.count({ where: { runId: result.id, code } }),
    ).toBe(n);
  expect((await run(cfg)).counters).toMatchObject({
    inserted: 0,
    creditsInserted: 0,
    repeated: 2,
  });
  await writeFile(file, line([a], mbid, '2001-02-29'));
  expect(
    (await run({ ...cfg, timestamp: '2026-02-01T00:00:00Z' })).counters
      .invalidDates,
  ).toBe(1);
  const link = await db.releaseGroupExternalId.findFirstOrThrow({
    where: { externalId: mbid },
    include: { releaseGroup: { include: { releaseGroupArtists: true } } },
  });
  expect(link.releaseGroup.firstReleaseYear).toBe(2004);
  expect(link.releaseGroup.releaseGroupArtists).toHaveLength(2);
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
    importGroups(
      url,
      cfg,
      ctrl.signal,
      (v) => {
        id = v;
      },
      () => ctrl.abort(),
    ),
  ).rejects.toThrow();
  const paused = await loadGroups(db, id);
  expect(paused).toMatchObject({
    state: 'PAUSED',
    counters: { processed: 1, inserted: 1 },
  });
  await expect(
    withWriter(url, async (write) =>
      write(async (tx) => {
        await saveGroups(
          tx,
          id,
          paused.counters,
          [parseGroup(second)],
          paused.params,
        );
        throw new Error('ROLLBACK_TEST');
      }),
    ),
  ).rejects.toThrow('ROLLBACK_TEST');
  expect(await loadGroups(db, id)).toEqual(paused);
  expect(
    await db.releaseGroupExternalId.count({ where: { externalId: mbid } }),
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
