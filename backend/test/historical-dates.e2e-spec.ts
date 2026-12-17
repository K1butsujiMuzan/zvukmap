import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { withWriter } from '../src/importer/session.js';
import {
  applyLifeDates,
  dryRunLifeDates,
} from '../src/importer/musicbrainz/life-date-backfill.js';
import { prepareLifeDateManifest } from '../src/importer/musicbrainz/life-date-manifest.js';
import { classify, saveArtist } from '../src/importer/musicbrainz/catalog.js';
import { parseArtist } from '../src/importer/musicbrainz/input.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

describe('Historical life dates (PostgreSQL)', () => {
  let db: PrismaClient;
  const url = getTestDatabaseUrl();
  const signal = new AbortController().signal;
  const silent = () => undefined;
  beforeAll(async () => {
    deployTestMigrations();
    db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    await db.dataSource.upsert({
      where: { code: 'musicbrainz' },
      create: { code: 'musicbrainz', name: 'MusicBrainz' },
      update: {},
    });
  }, 30000);
  afterAll(async () => db?.$disconnect());

  const record = (mbid: string, begin: string, end: string, ended = true) =>
    JSON.stringify({
      id: mbid,
      name: `History ${mbid}`,
      type: 'Person',
      'life-span': { begin, end, ended },
    });

  async function existing(
    mbid: string,
    birthYear: number | null,
    kind = 'PERSON',
  ) {
    const now = new Date();
    return db.artist.create({
      data: {
        name: `History ${mbid}`,
        nameKey: `history ${mbid}`,
        kind,
        birthYear,
        sourceCode: 'musicbrainz',
        observedAt: now,
        externalIds: {
          create: {
            sourceCode: 'musicbrainz',
            namespace: 'artist_mbid',
            externalId: mbid,
            method: 'NATIVE_ID',
            evidenceRef: mbid,
            observedAt: now,
            confirmedAt: now,
          },
        },
      },
    });
  }

  it('validates, resumes, journals and applies only unambiguous date gaps with the writer lock', async () => {
    const root = await mkdtemp(join(tmpdir(), 'task042-e2e-'));
    try {
      const file = join(root, 'artist.jsonl');
      const manifest = join(root, 'life.sqlite');
      const [old, mismatch, conflicting, group, invalid, missing, late] =
        Array.from({ length: 7 }, () => randomUUID());
      const ancient = await existing(old, null);
      const preserved = await existing(mismatch, 1815);
      const duplicate = await existing(conflicting, null);
      const groupArtist = await existing(group, null, 'GROUP');
      const invalidArtist = await existing(invalid, null);
      const contradictedActivity = await existing(late, null);
      await db.artist.update({
        where: { id: contradictedActivity.id },
        data: { activeToYear: 1949 },
      });
      await writeFile(
        file,
        [
          record(old, '1820', '1949'),
          record(old, '1820', '1949'),
          record(mismatch, '1810', '1850'),
          record(conflicting, '1810', '1850'),
          record(conflicting, '1811', '1850'),
          record(group, '1810', '1850'),
          record(invalid, '1810', '1850', false),
          record(missing, '1800', '1850'),
          record(late, '1910', '1977'),
        ].join('\n'),
      );
      expect(
        await prepareLifeDateManifest(file, manifest, null, signal),
      ).toMatchObject({
        finished: 'EOF',
        line: 9,
        invalid: 1,
      });
      await expect(
        prepareLifeDateManifest(file, manifest, 1, signal),
      ).rejects.toThrow('same archive');
      const options = { manifest, batch: 2, batches: 20, intervalMs: 0 };
      expect(await dryRunLifeDates(db, options, signal, silent)).toMatchObject({
        complete: true,
        totals: { examined: 7, updated: 2, missing: 1, conflicts: 4 },
      });
      expect(
        await db.artist.findUnique({ where: { id: ancient.id } }),
      ).toMatchObject({ deathYear: null });
      await withWriter(url, async () => {
        await expect(
          applyLifeDates(url, options, undefined, signal, silent),
        ).rejects.toThrow('WRITER_BUSY');
      });
      const first = await applyLifeDates(
        url,
        { ...options, batches: 1 },
        undefined,
        signal,
        silent,
      );
      expect(first).toMatchObject({
        state: 'PAUSED',
        row: 3,
        totals: { updated: 1 },
      });
      const finished = await applyLifeDates(
        url,
        options,
        first.id,
        signal,
        silent,
      );
      expect(finished).toMatchObject({
        state: 'COMPLETED',
        stopCode: 'EOF',
        totals: { updated: 2, conflicts: 4 },
      });
      await expect(
        applyLifeDates(url, options, first.id, signal, silent),
      ).resolves.toEqual(finished);
      const repeat = await applyLifeDates(
        url,
        options,
        undefined,
        signal,
        silent,
      );
      expect(repeat.totals).toMatchObject({
        updated: 0,
        unchanged: 2,
        conflicts: 4,
      });
      const changes = await db.$queryRaw<
        {
          artist_id: number;
          before_death_year: number | null;
          after_death_year: number;
        }[]
      >`
        SELECT artist_id, before_death_year, after_death_year FROM artist_life_date_change
        WHERE run_id = ${first.id} ORDER BY artist_id
      `;
      expect(changes).toEqual([
        {
          artist_id: ancient.id,
          before_death_year: null,
          after_death_year: 1949,
        },
        {
          artist_id: contradictedActivity.id,
          before_death_year: null,
          after_death_year: 1977,
        },
      ]);
      const unchanged = await db.artist.findMany({
        where: {
          id: {
            in: [preserved.id, duplicate.id, groupArtist.id, invalidArtist.id],
          },
        },
        orderBy: { id: 'asc' },
        select: { birthYear: true, deathYear: true },
      });
      expect(unchanged).toEqual(
        [1815, null, null, null].map((birthYear) => ({
          birthYear,
          deathYear: null,
        })),
      );
      const order = await db.$queryRaw<{ historical_order: number }[]>`
        SELECT historical_order FROM artist_catalog_order
        WHERE artist_id IN (${ancient.id}, ${contradictedActivity.id}) ORDER BY artist_id
      `;
      expect(order.map(({ historical_order }) => historical_order)).toEqual([
        1, 0,
      ]);
    } finally {
      for (const file of ['artist.jsonl', 'life.sqlite', 'life.sqlite-journal'])
        await rm(join(root, file), { force: true });
      await rmdir(root);
    }
  }, 30000);

  it('persists new PERSON dates through the base writer and preserves established dates', async () => {
    const mbid = randomUUID();
    const save = async (begin: string, end: string, observedAt: Date) => {
      const parsed = parseArtist(record(mbid, begin, end));
      if (typeof parsed === 'string') throw new Error(parsed);
      const item = classify(parsed, []);
      if (typeof item === 'string') throw new Error(item);
      return db.$transaction((tx) => saveArtist(tx, item, observedAt));
    };
    await expect(
      save('1770-12', '1827-03-26', new Date('2025-01-01')),
    ).resolves.toMatchObject({ outcome: 'inserted' });
    await expect(
      save('1771', '1827', new Date('2025-02-01')),
    ).resolves.toMatchObject({ outcome: 'updated' });
    const row = await db.artistExternalId.findUniqueOrThrow({
      where: {
        sourceCode_namespace_externalId: {
          sourceCode: 'musicbrainz',
          namespace: 'artist_mbid',
          externalId: mbid,
        },
      },
      include: { artist: true },
    });
    expect(row.artist).toMatchObject({
      birthYear: 1770,
      deathYear: 1827,
      activeFromYear: null,
      activeToYear: null,
    });
  });
});
