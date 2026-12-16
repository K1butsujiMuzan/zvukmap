import { randomUUID, randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { writeFile, unlink, mkdir, mkdtemp, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { configureHttp, httpOptions } from '../src/http.config.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';
import {
  importReleases,
  loadReleases,
  analyzeReleases,
} from '../src/importer/musicbrainz/release-run.js';
import { processBatch } from '../src/importer/musicbrainz/release-batch.js';
import { parseRelease } from '../src/importer/musicbrainz/release.js';
import { releaseLineTooLarge } from '../src/importer/musicbrainz/input.js';
import { withWriter } from '../src/importer/session.js';

const url = getTestDatabaseUrl(),
  file = join(tmpdir(), randomUUID() + '.jsonl');
const a = randomUUID(),
  b = randomUUID(),
  sourceCode = 'musicbrainz',
  fact = { sourceCode, observedAt: new Date() };
let db: PrismaService, app: INestApplication<App>, artistId: number;
const credit = (...ids: string[]) => ({
  'artist-credit': ids.map((id) => ({ artist: { id } })),
});
function song(...ids: string[]) {
  return { id: randomUUID(), title: 'Recording', ...credit(...ids) };
}
function track(position: number, recording = song()) {
  return {
    id: randomUUID(),
    position,
    recording,
    title: 'Track',
    number: 'A' + position,
  };
}
function edition(...tracks: ReturnType<typeof track>[]) {
  return {
    id: randomUUID(),
    title: 'Edition',
    media: [{ position: 1, tracks }],
    'release-group': { id: randomUUID(), title: 'Group' },
  };
}
const options = {
  file,
  limit: 100,
  maxLines: null,
  batch: 25,
  timestamp: '2026-01-01T00:00:00Z',
  countries: [] as string[],
};
async function run(rows: unknown[], countries: string[] = []) {
  await writeFile(file, rows.map((r) => JSON.stringify(r)).join('\n'));
  return importReleases(
    url,
    { ...options, countries },
    new AbortController().signal,
    () => {},
  );
}
beforeAll(async () => {
  deployTestMigrations();
  vi.stubEnv('MB_PG_PATHS', tmpdir());
  vi.stubEnv('MB_RESERVE_GIB', '0.001');
  vi.stubEnv('DATABASE_URL', url);
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('BETTER_AUTH_URL', 'http://127.0.0.1:5000');
  vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
  const { AppModule } = await import('../src/app.module.js');
  const mod = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  app = mod.createNestApplication<INestApplication<App>>(httpOptions);
  configureHttp(app);
  await app.init();
  db = app.get(PrismaService);
  await db.dataSource.upsert({
    where: { code: sourceCode },
    create: { code: sourceCode, name: 'MusicBrainz' },
    update: {},
  });
  const country = await db.geoArea.upsert({
    where: { isoAlpha2: 'XQ' },
    create: {
      ...fact,
      kind: 'COUNTRY',
      mapId: 'XQ',
      isoAlpha2: 'XQ',
      name: 'Test',
    },
    update: {},
  });
  for (const id of [a, b]) {
    const artist = await db.artist.create({
      data: { ...fact, name: 'Release test', nameKey: 'release test' },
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
    if (id === a) {
      artistId = artist.id;
      await db.artistGeo.create({
        data: {
          ...fact,
          artistId,
          areaId: country.id,
          kind: 'ASSOCIATED_AREA',
          evidenceKey: id,
          evidenceRef: id,
        },
      });
    }
  }
}, 30000);
afterAll(async () => {
  await app?.close();
  vi.unstubAllEnvs();
  await unlink(file).catch(() => {});
});
it('selects by nested group and collaboration, exposes editions linked through credits of the group or recording', async () => {
  const groupOnly = edition(track(1));
  groupOnly.media.push({ position: 2, tracks: [track(0)] });
  Object.assign(groupOnly['release-group'], credit(a));
  const duet = song(a, b);
  const va = {
    ...edition(track(1, duet)),
    ...credit('89ad4ac3-39f7-470e-963a-56509c546377'),
  };
  va.media.push({ position: 2, tracks: [track(0), track(1)] });
  const video = edition(
    track(1),
    track(2, Object.assign(song(a), { video: true })),
  );
  const rows = [groupOnly, va, video, edition(track(1, song(b)))];
  const result = await run(rows, ['XQ']);
  expect(result.counters).toMatchObject({
    selected: 2,
    byNestedGroup: 1,
    byRecording: 1,
    recordingCredits: 2,
    releaseCredits: 0,
    videosSkipped: 1,
    countryFiltered: 1,
    withoutLocalArtists: 1,
    tracksInserted: 5,
  });
  expect((await run(rows, ['XQ'])).counters).toMatchObject({
    repeated: 2,
    tracksRepeated: 5,
    recordingsInserted: 0,
  });
  const route = '/api/artists/' + artistId;
  const get = (path: string) => request(app.getHttpServer()).get(route + path);
  const groups = await get('/release-groups').expect(200);
  expect(groups.body.items).toHaveLength(2);
  expect((await get('/recordings').expect(200)).body.items).toHaveLength(1);
  const releases = await get('/releases').expect(200);
  expect(releases.body.items).toMatchObject([
    { associationTypes: ['RELEASE_GROUP_CREDIT'] },
    { associationTypes: ['RECORDING_CREDIT'] },
  ]);
  expect(
    (
      await get('/releases/' + releases.body.items[1].id + '/tracks').expect(
        200,
      )
    ).body.items,
  ).toHaveLength(3);
  const groupOnlyId = releases.body.items[0].id;
  const filtered = await get('/releases')
    .query({ releaseGroupId: releases.body.items[0].releaseGroupId })
    .expect(200);
  expect(filtered.body).toEqual({
    items: [releases.body.items[0]],
    nextCursor: null,
  });
  const trackPath = '/releases/' + groupOnlyId + '/tracks';
  const page = await get(trackPath).query({ limit: 1 }).expect(200);
  expect(page.body.items).toMatchObject([
    { mediumPosition: 1, trackPosition: 1, recording: { title: 'Recording' } },
  ]);
  expect(page.body.nextCursor).toEqual(expect.any(String));
  const next = await get(trackPath)
    .query({ cursor: page.body.nextCursor })
    .expect(200);
  expect(next.body).toMatchObject({
    items: [{ mediumPosition: 2, trackPosition: 0 }],
    nextCursor: null,
  });
  const recordings = await get('/recordings').expect(200);
  for (const track of [...page.body.items, ...next.body.items]) {
    expect(
      recordings.body.items.map((item: { id: string }) => item.id),
    ).not.toContain(track.recording.id);
  }
  const byStored = edition(
    track(1, { id: duet.id, title: 'Recording', ...credit() }),
  );
  const another = {
    ...edition(track(1)),
    'release-group': { id: groupOnly['release-group'].id, title: 'Group' },
  };
  expect((await run([byStored, another], ['XQ'])).counters).toMatchObject({
    selected: 2,
    byStoredRecording: 1,
    byGroup: 1,
  });
});
it('refuses moved and replaced tracks before writing groups or recordings', async () => {
  const t = track(1, song(a)),
    first = edition(t);
  await run([first]);
  const other = edition({ ...track(2, song(a)), id: t.id });
  const changed = {
    ...first,
    media: [{ position: 1, tracks: [track(1, song(a))] }],
  };
  const valid = edition(track(1, song(a)));
  expect((await run([other, changed, valid])).counters).toMatchObject({
    positions: 2,
    inserted: 1,
    groupsInserted: 1,
    recordingsInserted: 1,
  });
  expect(
    await db.releaseGroupExternalId.count({
      where: { externalId: other['release-group'].id },
    }),
  ).toBe(0);
  expect((await run([first])).counters.tracksRepeated).toBe(1);
});
it('splits a large edition and rolls back a failed batch including its checkpoint', async () => {
  const large = {
    ...edition(...Array.from({ length: 2100 }, (_, i) => track(i + 1))),
    ...credit(a),
  };
  const result = await run([large]);
  expect(result.counters).toMatchObject({
    tracksInserted: 2100,
    recordingsInserted: 2100,
  });
  const row = edition(track(1, song(a)));
  const saved = await loadReleases(db, result.id);
  const issueCount = await db.importIssue.count({
    where: { runId: result.id },
  });
  await expect(
    withWriter(url, (write) =>
      write(async (tx) => {
        const c = await processBatch(
          tx,
          result.id,
          saved.counters,
          [
            ...Array.from({ length: 6 }, () =>
              parseRelease(releaseLineTooLarge),
            ),
            parseRelease(JSON.stringify(row)),
          ],
          { countries: [], limit: null, observedAt: options.timestamp },
        );
        expect(c).toMatchObject({
          processed: 8,
          oversize: 6,
          invalid: 6,
          inserted: 2,
          issues: 5,
        });
        const issues = await tx.importIssue.findMany({
          where: { runId: result.id, code: 'RELEASE_LINE_TOO_LARGE' },
          orderBy: { itemKey: 'asc' },
        });
        expect(issues.map((issue) => issue.details)).toEqual(
          [2, 3, 4, 5, 6].map((line) => ({ line, mbid: null })),
        );
        await tx.$queryRaw`SELECT 1/0`;
      }),
    ),
  ).rejects.toThrow(/division by zero/);
  expect(
    await db.releaseExternalId.count({ where: { externalId: row.id } }),
  ).toBe(0);
  expect(await loadReleases(db, result.id)).toEqual(saved);
  expect(await db.importIssue.count({ where: { runId: result.id } })).toBe(
    issueCount,
  );
}, 30000);

it('resumes a TASK-017C archive checkpoint and replays a committed oversized row exactly once', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mb-release-'));
  try {
    const first = edition(track(1, song(a)));
    const next = edition(track(1, song(a)));
    await mkdir(join(root, 'mbdump'));
    const input = await open(join(root, 'mbdump', 'release'), 'w');
    try {
      const prefix = JSON.stringify(first) + '\n';
      await input.write(prefix);
      await input.write(
        '\n' + JSON.stringify(next),
        Buffer.byteLength(prefix) + 32 * 2 ** 20 + 1,
      );
    } finally {
      await input.close();
    }
    await writeFile(join(root, 'TIMESTAMP'), '2026-12-12 01:31:52.58973+00\n');
    await writeFile(join(root, 'REPLICATION_SEQUENCE'), '191182\n');
    await writeFile(join(root, 'SCHEMA_SEQUENCE'), '31\n');
    const archive = join(root, 'release.tar.xz');
    execFileSync(process.platform === 'win32' ? 'tar.exe' : 'bsdtar', [
      '-cJf',
      archive,
      '-C',
      root,
      'TIMESTAMP',
      'REPLICATION_SEQUENCE',
      'SCHEMA_SEQUENCE',
      'mbdump/release',
    ]);

    let id = 0;
    const before = new AbortController();
    await expect(
      importReleases(
        url,
        { ...options, file: archive, timestamp: null, limit: null, batch: 1 },
        before.signal,
        (runId) => {
          id = runId;
        },
        () => before.abort(),
      ),
    ).rejects.toThrow();
    // Reproduce the TASK-017C persisted state just before its fatal oversized row.
    const legacy = await db.importRun.update({
      where: { id },
      data: { stopCode: 'RELEASE_LINE_TOO_LARGE' },
      include: { scopes: true },
    });
    expect(legacy.rulesVersion).toBe('mb-release-1');
    expect(legacy.scopes[0]).toMatchObject({
      cursor: { line: 1 },
      counters: { processed: 1, selected: 1, inserted: 1, oversize: 0 },
    });

    const after = new AbortController();
    await expect(
      importReleases(
        url,
        id,
        after.signal,
        () => {},
        (line) => {
          if (line === 2) after.abort();
        },
      ),
    ).rejects.toThrow();
    expect(await loadReleases(db, id)).toMatchObject({
      state: 'PAUSED',
      stopCode: 'CANCELLED',
      counters: {
        processed: 2,
        oversize: 1,
        invalid: 1,
        selected: 1,
        issues: 1,
      },
    });
    expect(
      await importReleases(url, id, new AbortController().signal, () => {}),
    ).toMatchObject({
      state: 'COMPLETED',
      stopCode: 'EOF',
      counters: {
        processed: 3,
        oversize: 1,
        invalid: 1,
        selected: 2,
        inserted: 2,
        repeated: 0,
        batches: 3,
        issues: 1,
      },
    });
    expect(
      await db.importIssue.findMany({ where: { runId: id } }),
    ).toMatchObject([
      {
        itemKey: '2',
        code: 'RELEASE_LINE_TOO_LARGE',
        details: { line: 2, mbid: null },
      },
    ]);
    expect(
      await db.releaseExternalId.count({
        where: { externalId: { in: [first.id, next.id] } },
      }),
    ).toBe(2);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 30000);
it('pauses at committed rows, handles low space and resumes up to maxLines', async () => {
  const rows = Array.from({ length: 4 }, () => edition(track(1, song(a))));
  await writeFile(file, rows.map((x) => JSON.stringify(x)).join('\n'));
  const ctrl = new AbortController();
  let id = 0;
  await expect(
    importReleases(
      url,
      { ...options, batch: 1, maxLines: 3 },
      ctrl.signal,
      (x) => {
        id = x;
      },
      () => ctrl.abort(),
    ),
  ).rejects.toThrow();
  expect(await loadReleases(db, id)).toMatchObject({
    state: 'PAUSED',
    counters: { processed: 1 },
  });
  vi.stubEnv('MB_RESERVE_GIB', '100000000');
  const resume = () =>
    importReleases(url, id, new AbortController().signal, () => {});
  await expect(resume()).rejects.toThrow('LOW_DISK_SPACE');
  expect(await loadReleases(db, id)).toMatchObject({
    stopCode: 'LOW_DISK_SPACE',
    counters: { processed: 1 },
  });
  vi.stubEnv('MB_RESERVE_GIB', '0.001');
  expect(await resume()).toMatchObject({
    stopCode: 'MAX_LINES',
    counters: { processed: 3, inserted: 3 },
  });
  const report = await analyzeReleases(
    file,
    4,
    new AbortController().signal,
    [],
    url,
  );
  expect(report.counters.selected).toBe(4);
  expect(
    await db.releaseExternalId.count({ where: { externalId: rows[3].id } }),
  ).toBe(0);
});

it('bounds skipped examples across batches, verifies changed input and avoids partial credits', async () => {
  const skipped = Array.from({ length: 12 }, () => edition(track(1)));
  const direct = { ...edition(track(1)), ...credit(a, b) };
  const rows = [...skipped, direct, edition(track(1, song(a)))];
  await writeFile(file, rows.map((r) => JSON.stringify(r)).join('\n'));
  const finish = await importReleases(
    url,
    { ...options, batch: 4, limit: 1, countries: ['XQ'] },
    new AbortController().signal,
    () => {},
  );
  expect(finish).toMatchObject({
    stopCode: 'LIMIT',
    counters: {
      issues: 5,
      processed: 13,
      releaseCredits: 2,
      recordingCredits: 0,
    },
  });
  const abort = new AbortController();
  let id = 0;
  await expect(
    importReleases(
      url,
      { ...options, batch: 2 },
      abort.signal,
      (x) => {
        id = x;
      },
      () => abort.abort(),
    ),
  ).rejects.toThrow();
  await writeFile(file, '{}');
  await expect(
    importReleases(url, id, new AbortController().signal, () => {}),
  ).rejects.toThrow('INPUT_CHANGED');
  expect((await loadReleases(db, id)).state).toBe('FAILED');
});
it('uses an existing recording title only for a matching reference', async () => {
  const rec = song(a);
  await run([edition(track(1, rec))]);
  const ref = (id: string) => ({
    ...edition(Object.assign(track(1), { recording: { id } })),
    ...credit(a),
  });
  const result = await run([ref(rec.id), ref(randomUUID())]);
  expect(result.counters).toMatchObject({
    missingRecording: 1,
    tracksInserted: 1,
    recordingsInserted: 0,
  });
});
