import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { CatalogService } from '../src/catalog/catalog.service.js';
import type { CatalogQuery } from '../src/catalog/catalog.dto.js';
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
