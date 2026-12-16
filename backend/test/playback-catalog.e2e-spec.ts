import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PlaybackCatalog } from '../src/importer/musicbrainz/playback-catalog.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

describe('Playback catalog owner lookup (e2e)', () => {
  const namespace = 'spotify_track_id';
  const suffix = randomUUID();
  const conflict = { namespace, id: `conflict-${suffix}` };
  const duplicate = { namespace, id: `duplicate-${suffix}` };
  const otherNamespace = { namespace: 'youtube_video_id', id: conflict.id };
  let catalog: PlaybackCatalog;
  let firstId: number;
  let secondId: number;

  beforeAll(async () => {
    deployTestMigrations();
    const url = getTestDatabaseUrl();
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
    });
    try {
      const sourceCode = `owners-${suffix}`;
      const otherSource = `owners-other-${suffix}`;
      const observedAt = new Date('2020-01-01T00:00:00Z');
      await db.$transaction(async (tx) => {
        await tx.dataSource.createMany({
          data: [sourceCode, otherSource].map((code) => ({ code, name: code })),
        });
        const first = await tx.recording.create({
          data: { sourceCode, observedAt, title: 'First owner' },
        });
        const second = await tx.recording.create({
          data: { sourceCode: otherSource, observedAt, title: 'Second owner' },
        });
        firstId = first.id;
        secondId = second.id;
        const fact = {
          observedAt,
          confirmedAt: observedAt,
          method: 'REVIEWED',
          evidenceRef: 'fixture',
        };
        await tx.recordingExternalId.createMany({
          data: [
            {
              ...fact,
              namespace,
              externalId: conflict.id,
              sourceCode,
              recordingId: firstId,
            },
            {
              ...fact,
              namespace,
              externalId: conflict.id,
              sourceCode: otherSource,
              recordingId: secondId,
            },
            {
              ...fact,
              namespace,
              externalId: duplicate.id,
              sourceCode,
              recordingId: firstId,
            },
            {
              ...fact,
              namespace,
              externalId: duplicate.id,
              sourceCode: otherSource,
              recordingId: firstId,
            },
            {
              ...fact,
              namespace: otherNamespace.namespace,
              externalId: conflict.id,
              sourceCode,
              recordingId: secondId,
            },
          ],
        });
      });
    } finally {
      await db.$disconnect();
    }
    catalog = new PlaybackCatalog(url);
    await catalog.connect();
  }, 30_000);

  afterAll(() => catalog?.close());

  it('returns distinct owners from each source and keeps namespaces separate', async () => {
    const owners = await catalog.owners([conflict, otherNamespace, conflict]);
    expect(owners).toHaveLength(3);
    expect(owners).toEqual(
      expect.arrayContaining([
        { ...conflict, recordingId: firstId },
        { ...conflict, recordingId: secondId },
        { ...otherNamespace, recordingId: secondId },
      ]),
    );
  });

  it('omits missing identifiers and deduplicates the same owner across sources and inputs', async () => {
    const owners = await catalog.owners([
      { namespace, id: `missing-${suffix}` },
      { namespace: otherNamespace.namespace, id: duplicate.id },
      duplicate,
      duplicate,
    ]);
    expect(owners).toEqual([{ ...duplicate, recordingId: firstId }]);
  });
});
