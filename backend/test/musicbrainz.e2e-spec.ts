import { Client } from 'pg';
import { withWriter, importLockKey } from '../src/importer/session.js';
import { getTestDatabaseUrl } from './e2e-database.js';

import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  commitBatch,
  load,
  prepare,
  runImport,
} from '../src/importer/musicbrainz/run.js';
import { deployTestMigrations } from './e2e-database.js';
import { loadMatcher } from '../src/importer/musicbrainz/matcher.js';
import { parseArea } from '../src/importer/musicbrainz/areas.js';

beforeAll(() => deployTestMigrations(), 30000);

it('keeps the session lock across commits and refuses replacement', async () => {
  const url = getTestDatabaseUrl();
  const observer = new Client({ connectionString: url });
  await observer.connect();
  try {
    await withWriter(url, async (write) => {
      const pids = new Set<number>();
      for (let i = 0; i < 3; i++) {
        const [row] = await write(
          (tx) => tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() pid`,
        );
        pids.add(row.pid);
        expect(
          (
            await observer.query<{ ok: boolean }>(
              'SELECT pg_try_advisory_lock($1) ok',
              [importLockKey.toString()],
            )
          ).rows[0].ok,
        ).toBe(false);
      }
      expect(pids.size).toBe(1);
      await expect(withWriter(url, async () => true)).rejects.toThrow(
        'WRITER_BUSY',
      );
      expect(
        (
          await observer.query<{ ok: boolean }>(
            'SELECT pg_terminate_backend($1, 2000) ok',
            [...pids],
          )
        ).rows[0].ok,
      ).toBe(true);
      const callback = vi.fn(async () => true);
      await expect(write(callback)).rejects.toThrow();
      expect(callback).not.toHaveBeenCalled();
    });
    await withWriter(url, (write) => write((tx) => tx.$queryRaw`SELECT 1`));
  } finally {
    await observer.end();
  }
}, 15000);
it('rolls back a batch, verifies input and resumes without duplicates', async () => {
  const url = getTestDatabaseUrl();
  const file = join(tmpdir(), randomUUID());
  const record = () =>
    JSON.stringify({
      id: randomUUID(),
      type: 'Choir',
      country: 'RU',
      name: 'Test',
      aliases: [{ name: 'Alias' }, { name: 'Alias' }],
      'life-span': { begin: '2001' },
    });
  const first = record(),
    second = record(),
    extra = record();
  const content = [first, '{', second, first, extra].join('\n');
  const config = {
    file,
    countries: ['RU'],
    timestamp: '2026-12-12T00:00:00Z',
    batch: 2,
    limit: 4,
  };
  const cancel = new AbortController();
  const signal = new AbortController().signal;
  let id = 0;
  try {
    await writeFile(file, content);
    await expect(
      runImport(
        url,
        config,
        cancel.signal,
        (n) => {
          id = n;
        },
        () => cancel.abort(),
      ),
    ).rejects.toThrow();
    await withWriter(url, async (write) => {
      const paused = await write((tx) => load(tx, id));
      const areaId = randomUUID();
      const alias = randomUUID();
      const geoRecord = JSON.stringify({
        ...(JSON.parse(second) as Record<string, unknown>),
        country: 'ZZ',
        area: { id: areaId },
        'begin-area': { id: areaId },
        'end-area': { id: areaId },
      });
      expect(paused).toMatchObject({
        state: 'PAUSED',
        stopCode: 'CANCELLED',
        counters: { processed: 2, errors: 1, inserted: 1 },
      });
      await expect(
        write(async (tx) => {
          const country = await tx.geoArea.create({
            data: {
              kind: 'COUNTRY',
              mapId: randomUUID(),
              name: 'Fixture',
              isoAlpha2: 'ZZ',
              sourceCode: 'musicbrainz',
              observedAt: new Date(),
            },
          });
          const node = parseArea({
            id: areaId,
            name: 'Fixture',
            type: 'Country',
            'iso-3166-1-codes': ['ZZ'],
            aliases: [{ name: alias }],
          });
          const matcher = await loadMatcher(tx, new Map([[areaId, node]]));
          await commitBatch(
            tx,
            id,
            paused.counters,
            [prepare(geoRecord, []), prepare(geoRecord, []), prepare('{}', [])],
            new Date(config.timestamp),
            matcher,
          );
          const links = await tx.artistGeo.findMany({
            where: { areaId: country.id },
          });
          expect(links.map((l) => l.kind).sort()).toEqual([
            'ASSOCIATED_AREA',
            'DISSOLUTION',
            'FORMATION',
          ]);
          expect(
            new Set(
              links
                .filter((l) => l.kind !== 'DISSOLUTION')
                .map((l) => l.artistId),
            ).size,
          ).toBe(1);
          expect(await tx.geoAlias.count({ where: { alias } })).toBe(1);
          expect(
            await tx.geoExternalId.count({ where: { externalId: areaId } }),
          ).toBe(1);
          throw new Error('rollback');
        }),
      ).rejects.toThrow('rollback');
      expect(
        await write((tx) =>
          tx.geoExternalId.count({ where: { externalId: areaId } }),
        ),
      ).toBe(0);
      expect(await write((tx) => tx.geoAlias.count({ where: { alias } }))).toBe(
        0,
      );
      await expect(
        write(async (tx) => {
          await tx.importRun.update({
            where: { id },
            data: { params: { ...paused.params, limit: 10 } },
          });

          throw new Error('parameter change accepted');
        }),
      ).rejects.toThrow('import_run_inputs_immutable');
      expect(await write((tx) => load(tx, id))).toEqual(paused);
      expect(
        await write((tx) => tx.importIssue.count({ where: { runId: id } })),
      ).toBe(1);
    });
    await writeFile(file, content + ' ');
    await expect(runImport(url, id, signal, vi.fn())).rejects.toThrow(
      'INPUT_CHANGED',
    );
    await writeFile(file, content);
    expect(await runImport(url, id, signal, vi.fn())).toMatchObject({
      state: 'COMPLETED',
      counters: { processed: 4, inserted: 2, repeated: 1, errors: 1 },
    });
    await expect(runImport(url, id, signal, vi.fn())).rejects.toThrow(
      'NOT_RESUMABLE',
    );
    expect(
      (await runImport(url, config, signal, vi.fn())).counters.repeated,
    ).toBe(3);
    const changed = {
      ...(JSON.parse(first) as Record<string, unknown>),
      name: 'Older',
      aliases: [],
      'life-span': null,
    };
    await writeFile(file, JSON.stringify(changed));
    const older = await runImport(
      url,
      { ...config, timestamp: '2025-01-01T00:00:00Z' },
      signal,
      vi.fn(),
    );
    expect(older.counters.repeated).toBe(1);
    await withWriter(url, async (write) => {
      const report = await write((tx) => load(tx, id));
      expect(report.stopCode).toBe('LIMIT');
      const ids = [first, second, extra].map(
        (s) => (JSON.parse(s) as { id: string }).id,
      );
      const artists = await write((tx) =>
        tx.artist.findMany({
          where: { externalIds: { some: { externalId: { in: ids } } } },
          include: { aliases: true },
        }),
      );
      expect(artists).toHaveLength(2);
      for (const artist of artists) {
        expect(artist.name).toBe('Test');
        expect(artist.activeFromYear).toBe(2001);
        expect(artist.aliases).toHaveLength(1);
      }
    });
  } finally {
    await unlink(file);
  }
}, 30000);
