import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import {
  catalogCount,
  artistsByName,
  type CatalogFilters,
} from '../src/catalog/catalog-sql.js';
import {
  countPresence,
  type ResourceFilters,
} from '../src/catalog/catalog-presence.js';
import { getTestDatabaseUrl } from './e2e-database.js';
import { catalogCards } from '../src/catalog/catalog-cards.js';

describe('Exact resource totals', () => {
  let db: PrismaClient;
  beforeAll(() => {
    db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: getTestDatabaseUrl() }),
    });
  });
  afterAll(async () => {
    await db.$disconnect();
  });

  const base: CatalogFilters = {
    area: undefined,
    search: undefined,
    genreIds: [],
    artistKinds: [],
    resources: [],
  };

  it.each([
    { area: undefined, genreIds: [] },
    { area: undefined, genreIds: ['test'] },
    { area: { id: 10, kind: 'COUNTRY' }, genreIds: [] },
    { area: { id: 10, kind: 'COUNTRY' }, genreIds: ['test'] },
  ])('matches all flag combinations for %j', async ({ area, genreIds }) => {
    await db.$transaction(
      async (tx) => {
        // Shadow only this connection's tables, so global queries have a known universe.
        await tx.$executeRaw`CREATE TEMP TABLE artist ON COMMIT DROP AS SELECT id FROM generate_series(1,8) id`;
        await tx.$executeRaw`CREATE TEMP TABLE recording_artist ON COMMIT DROP AS SELECT id AS artist_id FROM artist WHERE id <= 4`;
        await tx.$executeRaw`CREATE TEMP TABLE artist_resource ON COMMIT DROP AS
        SELECT id AS artist_id, kind, CASE
          WHEN ((id-1) & bitmask) = 0 THEN 'https://user:pass@example.org'
          WHEN kind='CONTACT' THEN 'mailto:test@example.org'
          WHEN kind='SOCIAL' THEN 'https://música.example/test'
          WHEN id = 4 THEN 'https://[::1]:8443/music'
          ELSE 'https://example.org/music' END AS uri,
          source_code, NULL::text AS label
        FROM artist CROSS JOIN (VALUES ('MUSIC_LINK',1),('SOCIAL',2),('CONTACT',4)) kinds(kind,bitmask)
        CROSS JOIN (VALUES ('one'),('two')) sources(source_code)`;
        const flags = [undefined, false, true];
        await tx.$executeRaw`INSERT INTO recording_artist VALUES (1),(1)`;
        await tx.$executeRaw`CREATE TEMP TABLE geo_area ON COMMIT DROP AS
          SELECT * FROM (VALUES (10,'COUNTRY',NULL::int,NULL::int),(11,'CITY',10,NULL)) g(id,kind,country_id,region_id)`;
        await tx.$executeRaw`CREATE TEMP TABLE artist_geo ON COMMIT DROP AS
          SELECT id AS artist_id, 11 AS area_id, 'BIRTH' AS kind FROM artist WHERE id <= 6
          UNION ALL SELECT 1,10,'FORMATION'`;
        await tx.$executeRaw`CREATE TEMP TABLE genre ON COMMIT DROP AS SELECT 1 AS id, 'test' AS code`;
        await tx.$executeRaw`CREATE TEMP TABLE genre_term ON COMMIT DROP AS
          SELECT 'one' AS source_code, 'term' AS term_key, 1 AS genre_id`;
        await tx.$executeRaw`CREATE TEMP TABLE artist_genre ON COMMIT DROP AS
          SELECT id AS artist_id, 'one' AS source_code, 'term' AS term_key FROM artist WHERE id % 3 <> 0`;
        for (const hasRecordings of flags)
          for (const [music, social, contact] of flags.flatMap((m) =>
            flags.flatMap((s) => flags.map((c) => [m, s, c])),
          )) {
            const resources: ResourceFilters = (
              ['MUSIC_LINK', 'SOCIAL', 'CONTACT'] as const
            ).flatMap((kind, i) => {
              const flag = [music, social, contact][i];
              return flag === undefined ? [] : [[kind, flag] as const];
            });
            const expected = [1, 2, 3, 4, 5, 6, 7, 8].filter(
              (id) =>
                (!area || id <= 6) &&
                (!genreIds.length || id % 3 !== 0) &&
                (hasRecordings === undefined || id <= 4 === hasRecordings) &&
                [music, social, contact].every(
                  (flag, i) =>
                    flag === undefined || Boolean((id - 1) & (1 << i)) === flag,
                ),
            );
            expect(
              await countPresence(
                tx,
                catalogCount({
                  ...base,
                  area,
                  genreIds,
                  resources,
                  hasRecordings,
                }),
                resources,
              ),
            ).toBe(expected.length);
          }
        const resources: ResourceFilters = [['MUSIC_LINK', true]];
        // A confirmed link and an atypical link still represent one artist.
        await tx.$executeRaw`INSERT INTO artist_resource VALUES
          (2,'MUSIC_LINK','https://example.org:8443/also','two',NULL)`;
        if (!genreIds.length) {
          expect(
            await countPresence(
              tx,
              catalogCount({ ...base, area, resources, hasRecordings: true }),
              resources,
            ),
          ).toBe(2);
        }
        await tx.$executeRaw`INSERT INTO artist_resource SELECT 1,'MUSIC_LINK','https://example.org:8443/' || n,'one',NULL FROM generate_series(1,550) n`;
        expect(
          await countPresence(
            tx,
            catalogCount({ ...base, resources }),
            resources,
          ),
        ).toBe(5);
      },
      { isolationLevel: 'RepeatableRead' },
    );
  });

  it('propagates transaction expiry when loading cards after a slow page', async () => {
    await expect(
      db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT 1 FROM pg_sleep(0.25)`;
          await catalogCards(tx, [
            { id: 1, name: 'test', kind: null, key: 'test' },
          ]);
        },
        { timeout: 100 },
      ),
    ).rejects.toMatchObject({ code: 'P2028' });
  });

  it('keeps the page snapshot when a second connection publishes a resource', async () => {
    const sourceCode = 'snapshot-' + randomUUID();
    const fact = { sourceCode, observedAt: new Date() };
    await db.dataSource.create({
      data: { code: sourceCode, name: 'Snapshot test' },
    });
    const artist = await db.artist.create({
      data: { ...fact, name: sourceCode, nameKey: sourceCode },
    });
    const resources: ResourceFilters = [['MUSIC_LINK', true]];
    const filters = { ...base, search: sourceCode, resources };
    await db.$transaction(
      async (tx) => {
        expect(
          await tx.$queryRaw(artistsByName(filters, undefined, 2)),
        ).toEqual([]);
        await db.artistResource.create({
          data: {
            ...fact,
            artistId: artist.id,
            kind: 'MUSIC_LINK',
            uri: 'https://example.org:8443/music',
          },
        });
        expect(await countPresence(tx, catalogCount(filters), resources)).toBe(
          0,
        );
      },
      { isolationLevel: 'RepeatableRead' },
    );
    expect(
      await db.$transaction(
        (tx) => countPresence(tx, catalogCount(filters), resources),
        { isolationLevel: 'RepeatableRead' },
      ),
    ).toBe(1);
  });
});
