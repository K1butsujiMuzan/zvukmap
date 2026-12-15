import { randomUUID } from 'node:crypto';
import { writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';
import { withWriter } from '../src/importer/session.js';
import { runImport } from '../src/importer/musicbrainz/run.js';
import { enrich, loadEnrichment } from '../src/importer/musicbrainz/enrich.js';
import { saveFacts } from '../src/importer/musicbrainz/enrichment-batch.js';
import { facts } from '../src/importer/musicbrainz/facts.js';

beforeAll(() => deployTestMigrations(), 30000);

it('commits historical facts with progress, rolls back and resumes by snapshot', async () => {
  const url = getTestDatabaseUrl();
  const file = join(tmpdir(), randomUUID());
  const group = randomUUID(),
    person = randomUUID();
  const config = {
    file,
    countries: ['US'],
    limit: 2,
    batch: 1,
    timestamp: '2026-12-12T00:00:00Z',
  };
  const signal = new AbortController().signal;
  const cancel = new AbortController();
  const announce = vi.fn();
  const member = {
    type: 'member of band',
    'target-type': 'artist',
    ended: true,
  };
  const first = JSON.stringify({
    id: group,
    country: 'US',
    relations: [
      { ...member, direction: 'backward', artist: { id: person } },
      { ...member, direction: 'backward', artist: { id: randomUUID() } },
    ],
  });
  const second = JSON.stringify({
    id: person,
    country: 'US',
    relations: [
      { ...member, direction: 'forward', artist: { id: group } },
      {
        type: 'social network',
        'target-type': 'url',
        direction: 'forward',
        ended: false,
        url: { resource: 'https://example.org/' },
      },
    ],
    genres: [
      { id: '0e3fc579-2d24-4f20-9dae-736e1ec78798', name: 'rock', count: 1 },
    ],
  });
  const content = [first, second].join('\n');
  let id = 0;
  try {
    await writeFile(
      file,
      [
        { id: group, name: 'Fixture', type: 'Group' },
        { id: person, name: 'Fixture', type: 'Person' },
      ]
        .map((a) => JSON.stringify({ ...a, country: 'US' }))
        .join('\n'),
    );
    await runImport(url, config, signal, announce);
    await writeFile(file, content);
    await expect(
      enrich(
        url,
        { ...config, genres: true },
        cancel.signal,
        (n) => {
          id = n;
        },
        () => cancel.abort(),
      ),
    ).rejects.toThrow();
    await withWriter(url, async (write) => {
      const paused = await write((tx) => loadEnrichment(tx, id));
      expect(paused).toMatchObject({
        state: 'PAUSED',
        counters: { processed: 1, membersInserted: 1, unresolvedMembers: 1 },
      });
      await expect(
        write(async (tx) => {
          await saveFacts(
            tx,
            id,
            paused.counters,
            [facts(second, [], null)],
            new Date(config.timestamp),
          );
          throw new Error('ROLLBACK');
        }),
      ).rejects.toThrow('ROLLBACK');
      expect(
        (await write((tx) => loadEnrichment(tx, id))).counters.processed,
      ).toBe(1);
    });
    await writeFile(file, content + '\n');
    await expect(enrich(url, id, signal, announce)).rejects.toThrow(
      'INPUT_CHANGED',
    );
    await writeFile(file, content);
    const result = await enrich(url, id, signal, announce);
    expect(result.counters).toMatchObject({
      processed: 2,
      matched: 2,
      membersInserted: 1,
      linksInserted: 1,
      genresInserted: 1,
    });
    await expect(enrich(url, id, signal, announce)).rejects.toThrow(
      'NOT_RESUMABLE',
    );
    expect(
      (await enrich(url, { ...config, genres: true }, signal, announce))
        .counters,
    ).toMatchObject({
      membersInserted: 0,
      linksInserted: 0,
      genresInserted: 0,
    });
  } finally {
    await unlink(file);
  }
}, 30000);
