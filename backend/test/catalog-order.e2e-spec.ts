import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { CatalogService } from '../src/catalog/catalog.service.js';
import type { CatalogQuery } from '../src/catalog/catalog.dto.js';
import {
  catalogHistoryStatus,
  refreshCatalogHistoryBatch,
  setCatalogHistoryActive,
} from '../src/catalog/catalog-history.js';
import { lifeDateRulesVersion } from '../src/importer/musicbrainz/life-dates.js';
import {
  activateCatalogOrder,
  refreshCatalogOrderBatch,
} from '../src/catalog/catalog-order-refresh.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

describe('Catalog priority (PostgreSQL)', () => {
  let db: PrismaClient;
  beforeAll(() => {
    deployTestMigrations();
    db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: getTestDatabaseUrl() }),
    });
  }, 30000);
  afterAll(async () => {
    await db?.$disconnect();
  });

  it('switches historical rank with distinct cursor revisions, and refreshes changed dates', async () => {
    const rollback = new Error('Rollback history fixtures');
    await expect(
      db.$transaction(
        async (tx) => {
          const sourceCode = `history-${randomUUID()}`;
          await tx.dataSource.create({
            data: { code: sourceCode, name: sourceCode },
          });
          const observedAt = new Date();
          const artist = (name: string, deathYear?: number) =>
            tx.artist.create({
              data: {
                sourceCode,
                observedAt,
                kind: 'PERSON',
                deathYear,
                name: `${sourceCode} ${name}`,
                nameKey: `${sourceCode} ${name.toLowerCase()}`,
              },
            });
          const historical = await artist('A', 1949);
          const boundary = await artist('B', 1950);
          const unknown = await artist('C');
          const foreign = await artist('D');
          const genre = await tx.genre.create({
            data: { sourceCode, code: sourceCode, name: 'Test', observedAt },
          });
          await tx.genreTerm.create({
            data: {
              sourceCode,
              termKey: 'genre',
              genreId: genre.id,
              label: genre.name,
              observedAt,
            },
          });
          await tx.artistGenre.create({
            data: {
              artistId: historical.id,
              sourceCode,
              termKey: 'genre',
              observedAt,
            },
          });
          await tx.artistAlias.create({
            data: {
              sourceCode,
              artistId: unknown.id,
              alias: historical.name,
              nameKey: historical.nameKey,
              observedAt,
            },
          });
          await tx.$executeRaw`
        UPDATE artist_catalog_order SET tier = CASE WHEN artist_id = ${foreign.id} THEN 1 ELSE 0 END,
          editorial_order = CASE WHEN artist_id = ${historical.id} THEN 1 ELSE 2147483647 END,
          historical_order = 0
        WHERE artist_id BETWEEN ${historical.id} AND ${foreign.id}
      `;
          await tx.$executeRaw`
        UPDATE artist_catalog_order_state SET ready = true, revision = 73,
          historical_active = false, historical_high_water = ${foreign.id},
          historical_last_artist_id = ${historical.id - 1} WHERE id = 1
      `;
          await tx.$executeRaw`DROP INDEX IF EXISTS artist_catalog_order_history_page_idx`;
          const service = new CatalogService({
            $transaction: (read: (client: typeof tx) => unknown) => read(tx),
          } as PrismaService);
          const query = {
            genreIds: [],
            artistKinds: [],
            q: sourceCode,
            limit: '1',
          } satisfies CatalogQuery;
          const ids = (page: Awaited<ReturnType<CatalogService['list']>>) =>
            page.items.map(({ id }) => Number(id));
          const legacy = await service.list(query);
          expect(ids(legacy)).toEqual([historical.id]);
          const alphabetical = await service.list({ ...query, sort: 'name' });
          await expect(setCatalogHistoryActive(tx, true)).rejects.toThrow(
            'valid page index',
          );
          expect(await refreshCatalogHistoryBatch(tx, 2)).toMatchObject({
            phase: 'initial',
            processed: 2,
          });
          expect(await refreshCatalogHistoryBatch(tx, 2)).toMatchObject({
            phase: 'initial',
            processed: 2,
          });
          for (let batch = 0; batch < 10; batch++) {
            if (!(await refreshCatalogHistoryBatch(tx, 2000)).processed) break;
          }
          expect(
            ids(await service.list({ ...query, cursor: legacy.nextCursor! })),
          ).toEqual([boundary.id]);
          expect(await catalogHistoryStatus(tx)).toMatchObject({
            ready: false,
            indexReady: false,
          });
          await tx.$executeRaw`
        CREATE INDEX artist_catalog_order_history_page_idx
        ON artist_catalog_order (tier, historical_order, popularity_order, editorial_order, missing_facts, artist_id)
      `;
          await tx.importRun.create({
            data: {
              kind: 'DETAILS',
              state: 'COMPLETED',
              stopCode: 'EOF',
              rulesVersion: lifeDateRulesVersion,
              params: { coverage: 'EOF' },
              createdAt: observedAt,
              updatedAt: observedAt,
              finishedAt: observedAt,
            },
          });
          expect(await catalogHistoryStatus(tx)).toMatchObject({
            ready: true,
            indexReady: true,
          });
          await setCatalogHistoryActive(tx, true);
          await setCatalogHistoryActive(tx, true);
          expect(await catalogHistoryStatus(tx)).toMatchObject({
            active: true,
            revision: 74,
          });
          await expect(
            service.list({ ...query, cursor: legacy.nextCursor! }),
          ).rejects.toThrow('Cursor does not match');
          const first = await service.list(query);
          const received = ids(first);
          let next = first.nextCursor;
          while (next && received.length < 5) {
            const page = await service.list({ ...query, cursor: next });
            received.push(...ids(page));
            next = page.nextCursor;
          }
          expect(next).toBeNull();
          expect(received).toEqual([
            boundary.id,
            unknown.id,
            historical.id,
            foreign.id,
          ]);
          expect(
            ids(
              await service.list({ ...query, q: historical.name, limit: '10' }),
            ),
          ).toEqual([historical.id, unknown.id]);
          expect(
            ids(
              await service.list({
                ...query,
                q: undefined,
                genreIds: [genre.code],
              }),
            ),
          ).toEqual([historical.id]);
          expect(
            ids(
              await service.list({
                ...query,
                sort: 'name',
                cursor: alphabetical.nextCursor!,
              }),
            ),
          ).toEqual([boundary.id]);

          await tx.artist.update({
            where: { id: historical.id },
            data: { deathYear: null },
          });
          expect(await catalogHistoryStatus(tx)).toMatchObject({
            pending: true,
          });
          expect(await refreshCatalogHistoryBatch(tx, 10)).toMatchObject({
            phase: 'dirty',
            processed: 1,
          });
          expect(ids(await service.list(query))).toEqual([historical.id]);
          await tx.artist.update({
            where: { id: historical.id },
            data: { kind: 'GROUP', activeToYear: 1920 },
          });
          expect(await refreshCatalogHistoryBatch(tx, 10)).toMatchObject({
            phase: 'dirty',
            processed: 1,
          });
          expect(ids(await service.list(query))).toEqual([boundary.id]);
          await setCatalogHistoryActive(tx, false);
          await setCatalogHistoryActive(tx, false);
          expect(await catalogHistoryStatus(tx)).toMatchObject({
            active: false,
            revision: 75,
          });
          await expect(
            service.list({ ...query, cursor: first.nextCursor! }),
          ).rejects.toThrow('Cursor does not match');
          expect(ids(await service.list(query))).toEqual([historical.id]);
          throw rollback;
        },
        { timeout: 30000 },
      ),
    ).rejects.toBe(rollback);
  });

  it('resumes, gates activation, ranks real observations and editorial hints, and refreshes changed profiles', async () => {
    const rollback = new Error('Rollback fixtures');
    await expect(
      db.$transaction(
        async (tx) => {
          const sourceCode = `priority-${randomUUID()}`;
          await tx.dataSource.create({
            data: { code: sourceCode, name: sourceCode },
          });
          await tx.dataSource.upsert({
            where: { code: 'musicbrainz' },
            create: { code: 'musicbrainz', name: 'MusicBrainz' },
            update: {},
          });
          const observedAt = new Date();
          const prefix = sourceCode;
          const artist = (name: string) =>
            tx.artist.create({
              data: {
                sourceCode,
                observedAt,
                name: `${prefix} ${name}`,
                nameKey: `${prefix} ${name.toLowerCase()}`,
                kind: 'PERSON',
              },
            });
          const unknown = await artist('A Unknown');
          const world = await artist('World');
          const cis = await artist('CIS');
          const neighbor = await artist('Neighbor');
          const ordinary = await artist('Ordinary');
          const editorial = await artist('Editorial');
          const observed = await artist('Observed');
          const complete = await artist('Complete');
          const countries = new Map<string, number>();
          for (const mapId of ['RUS', 'BLR', 'ARM', 'USA']) {
            const area = await tx.geoArea.upsert({
              where: { kind_mapId: { kind: 'COUNTRY', mapId } },
              update: {},
              create: {
                name: mapId,
                kind: 'COUNTRY',
                mapId,
                sourceCode,
                observedAt,
              },
            });
            countries.set(mapId, area.id);
          }
          for (const [artistId, country] of [
            [world.id, 'USA'],
            [cis.id, 'ARM'],
            [neighbor.id, 'BLR'],
            [ordinary.id, 'RUS'],
            [editorial.id, 'RUS'],
            [observed.id, 'RUS'],
            [complete.id, 'RUS'],
            [observed.id, 'USA'],
          ] as const) {
            await tx.artistGeo.create({
              data: {
                artistId,
                areaId: countries.get(country)!,
                kind: 'ASSOCIATED_AREA',
                evidenceKey: country,
                evidenceRef: country,
                sourceCode,
                observedAt,
              },
            });
          }
          const mbid = randomUUID();
          await tx.artistExternalId.create({
            data: {
              artistId: editorial.id,
              externalId: mbid,
              namespace: 'artist_mbid',
              sourceCode: 'musicbrainz',
              method: 'NATIVE_ID',
              evidenceRef: mbid,
              observedAt,
              confirmedAt: observedAt,
            },
          });
          const metric = {
            sourceCode,
            platform: 'test',
            metricCode: 'audience',
          };
          await tx.artistPopularity.create({
            data: { ...metric, artistId: observed.id, value: '0', observedAt },
          });
          const genre = await tx.genre.create({
            data: {
              sourceCode,
              code: sourceCode,
              name: 'Priority Genre',
              observedAt,
            },
          });
          await tx.genreTerm.create({
            data: {
              sourceCode,
              termKey: 'genre',
              genreId: genre.id,
              label: genre.name,
              observedAt,
            },
          });
          await tx.artistGenre.create({
            data: {
              sourceCode,
              artistId: complete.id,
              termKey: 'genre',
              observedAt,
            },
          });
          await tx.artistAlias.create({
            data: {
              sourceCode,
              artistId: ordinary.id,
              alias: unknown.name,
              nameKey: unknown.nameKey,
              observedAt,
            },
          });

          const service = new CatalogService({
            $transaction: (read: (client: typeof tx) => unknown) => read(tx),
          } as PrismaService);
          // Isolate ranking progress from rows belonging to earlier suites. All changes roll back.
          await tx.$executeRaw`UPDATE artist_catalog_order_state SET high_water = ${complete.id},
        last_artist_id = ${unknown.id - 1}, ready = false, metric = '{}' WHERE id = 1`;
          const query = {
            genreIds: [],
            artistKinds: [],
            q: prefix,
            limit: '2',
            includeTotal: 'true',
          } satisfies CatalogQuery;
          const before = await service.list(query);
          expect(before.items[0].id).toBe(String(unknown.id));
          await expect(activateCatalogOrder(tx)).rejects.toThrow(
            'still pending',
          );
          const refresh = (size: number) =>
            refreshCatalogOrderBatch(tx, size, [mbid], Object.values(metric));
          expect(await refresh(2)).toMatchObject({
            phase: 'initial',
            processed: 2,
            lastArtistId: world.id,
          });
          expect(await refresh(2)).toMatchObject({
            phase: 'initial',
            processed: 2,
            lastArtistId: neighbor.id,
          });
          for (let i = 0; i < 10; i++) {
            const step = await refresh(2000);
            if (step.phase === 'dirty' && !step.processed) break;
          }
          await activateCatalogOrder(tx);
          await expect(
            service.list({ ...query, cursor: before.nextCursor! }),
          ).rejects.toThrow('Cursor does not match');
          const expected = [
            observed,
            editorial,
            complete,
            ordinary,
            neighbor,
            cis,
            world,
            unknown,
          ].map(({ id }) => String(id));
          const received: string[] = [];
          let cursor: string | undefined;
          for (let page = 0; page < 4; page++) {
            const result = await service.list({ ...query, cursor });
            expect(result.totalCount).toBe(8);
            received.push(...result.items.map(({ id }) => id));
            cursor = result.nextCursor ?? undefined;
          }
          expect(cursor).toBeUndefined();
          expect(received).toEqual(expected);
          const filtered = await service.list({
            ...query,
            hasRecordings: 'false',
            hasMusicLinks: 'false',
          });
          expect(filtered.totalCount).toBe(8);
          expect(filtered.items.map(({ id }) => id)).toEqual(
            expected.slice(0, 2),
          );
          const filteredNext = await service.list({
            ...query,
            hasRecordings: 'false',
            hasMusicLinks: 'false',
            cursor: filtered.nextCursor!,
          });
          expect(filteredNext.totalCount).toBe(filtered.totalCount);
          expect(filteredNext.items.map(({ id }) => id)).toEqual(
            expected.slice(2, 4),
          );
          const first = await service.list({
            ...query,
            q: undefined,
            genreIds: [genre.code],
          });
          expect(first.items.map(({ id }) => id)).toEqual([
            String(complete.id),
          ]);
          const exact = await service.list({
            ...query,
            q: unknown.name,
            limit: '10',
          });
          expect(exact.items.map(({ id }) => id)).toEqual([
            String(unknown.id),
            String(ordinary.id),
          ]);
          expect(
            (await service.list({ ...query, countryCode: 'BLR' })).items.map(
              ({ id }) => id,
            ),
          ).toEqual([String(neighbor.id)]);
          expect(
            (await service.list({ ...query, sort: 'name' })).items.map(
              ({ id }) => id,
            ),
          ).toEqual(before.items.map(({ id }) => id));
          expect(
            (await service.list({ ...query, ...metric, sort: 'popularity' }))
              .items[0].id,
          ).toBe(String(observed.id));
          expect(
            (await service.list({ ...query, ...metric, minPopularity: '0' }))
              .totalCount,
          ).toBe(1);

          const newcomer = await artist('Newcomer');
          expect(
            (await service.list({ ...query, q: newcomer.name })).items[0].id,
          ).toBe(String(newcomer.id));
          await tx.artistGeo.create({
            data: {
              artistId: newcomer.id,
              areaId: countries.get('RUS')!,
              kind: 'BIRTH',
              evidenceKey: 'birth',
              evidenceRef: 'birth',
              sourceCode,
              observedAt,
            },
          });
          expect(await refresh(2000)).toMatchObject({
            phase: 'dirty',
            processed: 1,
          });
          expect(await refresh(2000)).toMatchObject({
            phase: 'dirty',
            processed: 0,
          });
          const [rank] = await tx.$queryRaw<
            { tier: number }[]
          >`SELECT tier FROM artist_catalog_order WHERE artist_id = ${newcomer.id}`;
          expect(rank.tier).toBe(0);
          throw rollback;
        },
        { timeout: 30000 },
      ),
    ).rejects.toBe(rollback);
  });
});
