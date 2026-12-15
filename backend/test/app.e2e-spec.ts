import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { AnalyticsService } from '../src/analytics/analytics.module.js';
import { nameKey } from '../src/common/name-key.js';
import { configureHttp, httpOptions } from '../src/http.config.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

const frontendOrigin = 'http://127.0.0.1:3000';
const apiOrigin = 'http://127.0.0.1:5000';

describe('HTTP and authentication (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let server: App;

  beforeAll(async () => {
    deployTestMigrations();
    vi.stubEnv('DATABASE_URL', getTestDatabaseUrl());
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('BETTER_AUTH_URL', apiOrigin);
    vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
    vi.stubEnv('APP_CORS_ORIGINS', frontendOrigin);
    vi.stubEnv('SWAGGER_ENABLED', 'true');
    vi.stubEnv('GOOGLE_CLIENT_ID', '');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    vi.stubEnv('GITHUB_CLIENT_ID', 'incomplete-test-config');
    vi.stubEnv('GITHUB_CLIENT_SECRET', '');
    vi.stubEnv('EMAIL_HOST', '');
    vi.stubEnv('EMAIL_USER', '');
    vi.stubEnv('EMAIL_PASSWORD', '');
    vi.stubEnv('EMAIL_FROM', '');

    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = fixture.createNestApplication<INestApplication<App>>(httpOptions);
    configureHttp(app);
    await app.init();
    server = app.getHttpServer();
  }, 30_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  describe('public map API', () => {
    const sourceCode = `map-${randomUUID()}`;
    const countryCode = `${sourceCode}-atlas`;
    const regionId = `${sourceCode}-region`;
    const cityId = `${sourceCode}-001`;
    const directId = `${sourceCode}-002`;
    const emptyId = `${sourceCode}-003`;
    const rock = `${sourceCode}-rock`;
    const jazz = `${sourceCode}-jazz`;
    let prisma: PrismaService | undefined;
    let group: number;
    let solo: number;
    let unclassified: number;
    let emptyArtist: number;
    let directArea: number;

    beforeAll(async () => {
      prisma = app?.get(PrismaService);
      if (!prisma) throw new Error('Expected the app database');
      const observedAt = new Date();
      const base = { sourceCode, observedAt };
      ({ group, solo, unclassified, emptyArtist, directArea } =
        await prisma.$transaction(async (tx) => {
          await tx.dataSource.create({
            data: { code: sourceCode, name: 'Map API test fixtures' },
          });
          const country = await tx.geoArea.create({
            data: {
              ...base,
              kind: 'COUNTRY',
              mapId: countryCode,
              name: 'Atlas country',
            },
          });
          const region = await tx.geoArea.create({
            data: {
              ...base,
              kind: 'REGION',
              mapId: regionId,
              name: 'Test region',
              countryId: country.id,
            },
          });
          const child = { ...base, kind: 'CITY', countryId: country.id };
          const city = await tx.geoArea.create({
            data: {
              ...child,
              mapId: cityId,
              name: 'Test city',
              regionId: region.id,
              longitude: 37.62,
              latitude: 55.75,
            },
          });
          const direct = await tx.geoArea.create({
            data: { ...child, mapId: directId, name: 'City without a region' },
          });
          const empty = await tx.geoArea.create({
            data: { ...child, mapId: emptyId, name: 'Unmeasured city' },
          });
          const band = await tx.artist.create({
            data: { ...base, name: 'Band', nameKey: 'band', kind: 'GROUP' },
          });
          const person = await tx.artist.create({
            data: {
              ...base,
              name: 'Person',
              nameKey: 'person',
              kind: 'PERSON',
            },
          });
          const unknown = await tx.artist.create({
            data: { ...base, name: 'Unclassified', nameKey: 'unclassified' },
          });
          const unlinked = await tx.artist.create({
            data: { ...base, name: 'Unlinked', nameKey: 'unlinked' },
          });
          const alias = `Café Ёлка %_!\\ ${sourceCode}`;
          await tx.artistAlias.createMany({
            data: (
              [
                [band.id, alias],
                [person.id, alias],
                [band.id, 'The Band'],
              ] as const
            ).map(([artistId, alias]) => ({
              ...base,
              artistId,
              alias,
              nameKey: nameKey(alias),
            })),
          });
          await tx.artistResource.createMany({
            data: [
              'https://a@invalid.test/artist.jpg',
              'https://example.test/artist.jpg',
            ].map((uri) => ({
              ...base,
              artistId: band.id,
              kind: 'IMAGE',
              uri,
              rightsRef: 'test',
            })),
          });
          await tx.artistPopularity.createMany({
            data: [
              {
                artistId: band.id,
                value: '999999999999999999.000001',
                platform: 'test',
              },
              {
                artistId: person.id,
                value: '999999999999999999.000001',
                platform: 'test',
              },
              { artistId: unknown.id, value: '0', platform: 'test' },
              {
                artistId: unlinked.id,
                value: '999999999999999999.999999',
                platform: 'other',
              },
            ].map((metric) => ({
              ...base,
              metricCode: 'listeners',
              ...metric,
            })),
          });
          await tx.artistGeo.createMany({
            data: [
              { artistId: band.id, areaId: city.id, kind: 'FORMATION' },
              { artistId: band.id, areaId: city.id, kind: 'FORMATION' },
              { artistId: band.id, areaId: region.id, kind: 'ASSOCIATED_AREA' },
              { artistId: band.id, areaId: direct.id, kind: 'BASED_IN' },
              { artistId: band.id, areaId: empty.id, kind: 'DISSOLUTION' },
              { artistId: person.id, areaId: city.id, kind: 'BIRTH' },
              {
                artistId: unknown.id,
                areaId: direct.id,
                kind: 'ASSOCIATED_AREA',
              },
            ].map((link, index) => ({
              ...base,
              ...link,
              evidenceRef: 'test',
              evidenceKey: String(index),
            })),
          });
          for (const { code, name, terms, artists } of [
            {
              code: rock,
              name: 'Rock',
              terms: ['rock', 'rock-alias'],
              artists: [band.id, unknown.id],
            },
            {
              code: jazz,
              name: 'Jazz',
              terms: ['jazz'],
              artists: [band.id, person.id],
            },
          ]) {
            const genre = await tx.genre.create({
              data: { ...base, code, name },
            });
            await tx.genreTerm.createMany({
              data: terms.map((termKey) => ({
                ...base,
                genreId: genre.id,
                termKey,
                label: termKey,
              })),
            });
            await tx.artistGenre.createMany({
              data: terms.flatMap((termKey) =>
                artists.map((artistId) => ({ ...base, termKey, artistId })),
              ),
            });
          }
          return {
            group: band.id,
            solo: person.id,
            unclassified: unknown.id,
            emptyArtist: unlinked.id,
            directArea: direct.id,
          };
        }));
    });

    afterAll(async () => {
      await prisma?.$transaction(async (tx) => {
        await tx.artistPopularity.deleteMany({ where: { sourceCode } });
        await tx.artistResource.deleteMany({ where: { sourceCode } });
        await tx.artistAlias.deleteMany({ where: { sourceCode } });
        await tx.artistGenre.deleteMany({ where: { sourceCode } });
        await tx.genreTerm.deleteMany({ where: { sourceCode } });
        await tx.genre.deleteMany({ where: { sourceCode } });
        await tx.artistGeo.deleteMany({ where: { sourceCode } });
        await tx.artist.deleteMany({ where: { sourceCode } });
        for (const kind of ['CITY', 'REGION', 'COUNTRY']) {
          await tx.geoArea.deleteMany({ where: { sourceCode, kind } });
        }
        await tx.dataSource.deleteMany({ where: { code: sourceCode } });
      });
    });

    it('serves literal case-insensitive search and combined catalog filters anonymously', async () => {
      const url = '/api/artists';
      for (const q of [
        `CAFÉ ЁЛКА %_!\\ ${sourceCode}`,
        `%_!\\ ${sourceCode}`,
      ]) {
        const page = await request(server)
          .get(url)
          .query({ q, countryCode })
          .expect(200);
        expect(page.body.items.map(({ id }: { id: string }) => id)).toEqual([
          String(group),
          String(solo),
        ]);
      }

      const byNameAndAlias = await request(server)
        .get(url)
        .query({ q: 'bAnD' })
        .expect(200);
      expect(
        byNameAndAlias.body.items.filter(
          ({ id }: { id: string }) => id === String(group),
        ),
      ).toHaveLength(1);

      const page = await request(server)
        .get(url)
        .query({
          countryCode,
          regionId,
          cityId,
          q: 'aN',
          genreIds: [rock, jazz],
          artistKinds: 'GROUP',
        })
        .expect(200);
      expect(page.body.nextCursor).toBeNull();
      expect(page.body.items).toHaveLength(1);
      expect(page.body.items[0]).toMatchObject({
        id: String(group),
        name: 'Band',
        kind: 'GROUP',
        imageUrl: 'https://example.test/artist.jpg',
        genres: [
          { id: jazz, name: 'Jazz' },
          { id: rock, name: 'Rock' },
        ],
        geography: expect.arrayContaining([
          {
            type: 'FORMATION',
            area: {
              kind: 'city',
              id: cityId,
              countryCode,
              regionId,
              name: 'Test city',
            },
          },
          {
            type: 'DISSOLUTION',
            area: {
              kind: 'city',
              id: emptyId,
              countryCode,
              regionId: null,
              name: 'Unmeasured city',
            },
          },
        ]),
      });
      expect(page.body.items[0].geography).toHaveLength(4);
      await request(server).get(url).query({ cityId: emptyId }).expect(200, {
        items: [],
        nextCursor: null,
      });
      const noRegion = await request(server)
        .get(url)
        .query({ countryCode, cityId: directId })
        .expect(200);
      expect(noRegion.body.items.map(({ id }: { id: string }) => id)).toEqual([
        String(group),
        String(unclassified),
      ]);
      await request(server)
        .get(url)
        .query({ cityId: directId, regionId })
        .expect(400);
    });

    it('preserves numeric precision, ties, zeros and the unknown popularity segment', async () => {
      const url = '/api/artists';
      const q = sourceCode;
      if (!prisma) throw new Error('Expected Prisma');
      await prisma.artistAlias.createMany({
        data: [unclassified, emptyArtist].map((artistId) => ({
          artistId,
          sourceCode,
          alias: q,
          nameKey: q,
          observedAt: new Date(),
        })),
      });
      const query = {
        q,
        sort: 'popularity',
        sourceCode,
        platform: 'test',
        metricCode: 'listeners',
        limit: 1,
      };
      let cursor: string | null = null;
      for (const [id, value] of [
        [group, '999999999999999999.000001'],
        [solo, '999999999999999999.000001'],
        [unclassified, '0.000000'],
        [emptyArtist, undefined],
      ] as const) {
        const page = await request(server)
          .get(url)
          .query(cursor ? { ...query, cursor } : query)
          .expect(200);
        expect(page.body.items).toHaveLength(1);
        expect(page.body.items[0].id).toBe(String(id));
        expect(
          page.body.items[0].popularity.find(
            (item: { platform: string }) => item.platform === 'test',
          )?.value,
        ).toBe(value);
        cursor = page.body.nextCursor as string | null;
      }
      expect(cursor).toBeNull();
      const startingInKnown = await request(server)
        .get(url)
        .query({ ...query, limit: 3 })
        .expect(200);
      await request(server)
        .get(url)
        .query({
          ...query,
          cursor: startingInKnown.body.nextCursor,
          q: 'different',
        })
        .expect(400);
      const threshold = await request(server)
        .get(url)
        .query({
          ...query,
          sort: 'name',
          limit: 50,
          minPopularity: '999999999999999999.000001',
        })
        .expect(200);
      expect(threshold.body.items.map(({ id }: { id: string }) => id)).toEqual([
        String(group),
        String(solo),
      ]);
    });

    it('serves the geographic hierarchy and canonical genres without a session', async () => {
      const url = '/api/geography/areas';
      const countries = await request(server)
        .get(url)
        .query({ kind: 'country', limit: 1000 })
        .expect(200);
      expect(countries.body.items).toContainEqual({
        id: countryCode,
        kind: 'country',
        countryCode,
        name: 'Atlas country',
        parent: null,
        coordinates: null,
      });
      const first = await request(server)
        .get(`${url}/country/${countryCode}/children`)
        .query({ limit: 1 })
        .expect(200);
      expect(first.body.items).toEqual([
        expect.objectContaining({ id: regionId, kind: 'region' }),
      ]);
      const next = await request(server)
        .get(`${url}/country/${countryCode}/children`)
        .query({ cursor: first.body.nextCursor })
        .expect(200);
      expect(next.body).toEqual({
        items: [
          expect.objectContaining({
            id: directId,
            kind: 'city',
            parent: { id: countryCode, kind: 'country' },
          }),
          expect.objectContaining({ id: emptyId, kind: 'city' }),
        ],
        nextCursor: null,
      });
      expect(next.body.items[0]).not.toHaveProperty('regionId');
      const siblings = await request(server)
        .get(`${url}/region/${regionId}/children`)
        .expect(200);
      expect(siblings.body.items).toEqual([
        {
          kind: 'city',
          id: cityId,
          name: 'Test city',
          countryCode,
          regionId,
          parent: { id: regionId, kind: 'region' },
          coordinates: [37.62, 55.75],
        },
      ]);
      await request(server)
        .get(`${url}/city/${cityId}/children`)
        .expect(200, { items: [], nextCursor: null });
      const genres = await request(server)
        .get('/api/genres?limit=1000')
        .expect(200);
      expect(genres.body.items).toEqual(
        expect.arrayContaining([
          { id: rock, name: 'Rock' },
          { id: jazz, name: 'Jazz' },
        ]),
      );
    });

    it('rolls up distinct artists and applies combined filters before counting', async () => {
      const url = '/api/map/artist-counts';
      const country = await request(server)
        .get(url)
        .query({ kind: 'country', limit: 1000 })
        .expect(200);
      expect(country.body.items).toContainEqual({
        kind: 'country',
        id: countryCode,
        count: 3,
      });
      const scope = { parentKind: 'country', parentId: countryCode };
      const regions = await request(server)
        .get(url)
        .query({ ...scope, kind: 'region' })
        .expect(200);
      expect(regions.body.items).toEqual([
        { kind: 'region', id: regionId, count: 2 },
      ]);
      const cities = await request(server)
        .get(url)
        .query({ ...scope, kind: 'city' })
        .expect(200);
      expect(cities.body.items).toEqual([
        { kind: 'city', id: cityId, count: 2 },
        { kind: 'city', id: directId, count: 2 },
        { kind: 'city', id: emptyId, count: null },
      ]);
      const filtered = await request(server)
        .get(url)
        .query({ ...scope, kind: 'city', limit: 1 })
        .query(`genreIds=${rock}&genreIds=${jazz}&artistKinds=GROUP`)
        .expect(200);
      expect(filtered.body.items).toEqual([
        { kind: 'city', id: cityId, count: 1 },
      ]);
      const filteredNext = await request(server)
        .get(url)
        .query({ ...scope, kind: 'city', cursor: filtered.body.nextCursor })
        .query(`genreIds=${jazz}&genreIds=${rock}&artistKinds=GROUP`)
        .expect(200);
      expect(filteredNext.body).toEqual({
        items: [
          { kind: 'city', id: directId, count: 1 },
          { kind: 'city', id: emptyId, count: null },
        ],
        nextCursor: null,
      });
      await request(server)
        .get(url)
        .query({ ...scope, kind: 'city', cursor: filtered.body.nextCursor })
        .expect(400);
      const anyKind = await request(server)
        .get(url)
        .query({ ...scope, kind: 'city' })
        .query('artistKinds=PERSON&artistKinds=GROUP')
        .expect(200);
      expect(anyKind.body.items).toEqual([
        { kind: 'city', id: cityId, count: 2 },
        { kind: 'city', id: directId, count: 1 },
        { kind: 'city', id: emptyId, count: null },
      ]);
      const personWithEitherGenre = await request(server)
        .get(url)
        .query({ parentKind: 'region', parentId: regionId, kind: 'city' })
        .query(`genreIds=${rock}&genreIds=${jazz}&artistKinds=PERSON`)
        .expect(200);
      expect(personWithEitherGenre.body.items).toEqual([
        { kind: 'city', id: cityId, count: 1 },
      ]);
    });

    it('passes only returned territories to aggregation', async () => {
      if (!app || !prisma) throw new Error('Expected the app database');
      const { id } = await prisma.geoArea.findUniqueOrThrow({
        where: { kind_mapId: { kind: 'CITY', mapId: cityId } },
        select: { id: true },
      });
      const count = vi.spyOn(app.get(AnalyticsService), 'countArtists');
      try {
        await request(server)
          .get('/api/map/artist-counts')
          .query({
            kind: 'city',
            parentKind: 'country',
            parentId: countryCode,
            limit: 1,
          })
          .expect(200);
        expect(count).toHaveBeenCalledExactlyOnceWith([id], {
          genreIds: [],
          artistKinds: [],
        });
      } finally {
        count.mockRestore();
      }
    });

    it('returns all distinct confirmed links, including biographical links', async () => {
      const geo = await request(server)
        .get(`/api/artists/${group}/geography`)
        .expect(200);
      expect(geo.body.artistId).toBe(String(group));
      expect(geo.body.links).toHaveLength(4);
      expect(geo.body.links).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            type: 'FORMATION',
            area: expect.objectContaining({ id: cityId }),
          }),
          expect.objectContaining({
            type: 'DISSOLUTION',
            area: expect.objectContaining({ id: emptyId }),
          }),
          expect.objectContaining({
            type: 'ASSOCIATED_AREA',
            area: expect.objectContaining({ id: regionId }),
          }),
          expect.objectContaining({
            type: 'BASED_IN',
            area: expect.objectContaining({ id: directId }),
          }),
        ]),
      );
      await request(server)
        .get(`/api/artists/${emptyArtist}/geography`)
        .expect(200, { artistId: String(emptyArtist), links: [] });
    });

    it('reads committed import batches without blocking on an uncommitted write', async () => {
      if (!prisma) throw new Error('Expected the app database');
      const url = '/api/map/artist-counts';
      const scope = {
        parentKind: 'country',
        parentId: countryCode,
        kind: 'city',
      };
      await prisma.$transaction(async (tx) => {
        await tx.artistGeo.create({
          data: {
            sourceCode,
            artistId: emptyArtist,
            areaId: directArea,
            kind: 'BASED_IN',
            observedAt: new Date(),
            evidenceRef: 'test',
            evidenceKey: 'live',
          },
        });
        const during = await request(server)
          .get(url)
          .query(scope)
          .timeout(3000)
          .expect(200);
        expect(during.body.items).toContainEqual({
          id: directId,
          kind: 'city',
          count: 2,
        });
      });
      try {
        const after = await request(server).get(url).query(scope).expect(200);
        expect(after.body.items).toContainEqual({
          id: directId,
          kind: 'city',
          count: 3,
        });
      } finally {
        await prisma.artistGeo.deleteMany({
          where: { artistId: emptyArtist, sourceCode, evidenceKey: 'live' },
        });
      }
    });

    it('validates parameters and documents all routes', async () => {
      const url = '/api/map/artist-counts';
      await request(server).get(url).expect(400);
      await request(server)
        .get(url)
        .query({ kind: 'city', parentId: countryCode })
        .expect(400);
      await request(server)
        .get(url)
        .query({ kind: 'city', parentKind: 'country' })
        .expect(400);
      await request(server)
        .get(url)
        .query({ kind: 'city', genreIds: 'missing' })
        .expect(400);
      await request(server)
        .get(url)
        .query({ kind: 'city', artistKinds: 'OTHER' })
        .expect(400);
      await request(server)
        .get(url)
        .query({ kind: 'city', parentKind: 'country', parentId: 'missing' })
        .expect(404);
      await request(server)
        .get('/api/geography/areas/country/missing/children')
        .expect(404);
      await request(server)
        .get('/api/artists/2147483647/geography')
        .expect(404);
      await request(server)
        .get('/api/artists/2147483648/geography')
        .expect(400);
      await request(server).get('/api/genres?limit=1001').expect(400);
      await request(server).get('/api/genres?unexpected=true').expect(400);
      const docs = await request(server).get('/api/docs-json').expect(200);
      for (const path of [
        '/api/geography/areas',
        '/api/geography/areas/{kind}/{id}/children',
        url,
        '/api/artists/{artistId}/geography',
        '/api/genres',
      ]) {
        expect(
          docs.body.paths[path].get.responses['200'].content,
        ).toBeDefined();
        expect(docs.body.paths[path].get.security).toBeUndefined();
      }
    });
  });

  it('paginates equal Unicode names and keeps bare cards compact at limits 50 and 100', async () => {
    if (!app) throw new Error('Expected the app database');
    const prisma = app.get(PrismaService);
    const sourceCode = `catalog-${randomUUID()}`;
    const name = `Тихий Маяк ${sourceCode}`;
    const url = '/api/artists';
    const q = `ий МАЯК ${sourceCode}`;
    await prisma.dataSource.create({
      data: { code: sourceCode, name: 'Catalog size fixtures' },
    });
    try {
      const artists = await prisma.artist.createManyAndReturn({
        data: Array.from({ length: 105 }, () => ({
          sourceCode,
          observedAt: new Date(),
          name,
          nameKey: nameKey(name),
        })),
        select: { id: true },
      });
      const ids = artists
        .map(({ id }) => id)
        .sort((a, b) => a - b)
        .map(String);
      for (const limit of [50, 100]) {
        const page = await request(server)
          .get(url)
          .query({ q, limit })
          .expect(200);
        expect(page.body.items.map(({ id }: { id: string }) => id)).toEqual(
          ids.slice(0, limit),
        );
        expect(page.body.items[0]).toEqual({
          id: ids[0],
          name,
          kind: null,
          imageUrl: null,
          genres: [],
          geography: [],
          popularity: [],
        });
        expect(Buffer.byteLength(page.text)).toBeLessThan(250 * limit);
        const next = await request(server)
          .get(url)
          .query({
            q: q.toLowerCase(),
            limit: 100,
            cursor: page.body.nextCursor,
          })
          .expect(200);
        expect(next.body.items.map(({ id }: { id: string }) => id)).toEqual(
          ids.slice(limit),
        );
        expect(next.body.nextCursor).toBeNull();
      }

      const artistId = Number(ids[0]);
      await prisma.artistPopularity.create({
        data: {
          artistId,
          sourceCode,
          observedAt: new Date(),
          platform: 'test',
          metricCode: 'test',
          value: '0',
        },
      });
      const query = {
        q,
        sort: 'popularity',
        sourceCode,
        platform: 'test',
        metricCode: 'test',
      };
      const first = await request(server).get(url).query(query).expect(200);
      const second = await request(server)
        .get(url)
        .query({ ...query, cursor: first.body.nextCursor })
        .expect(200);
      const third = await request(server)
        .get(url)
        .query({ ...query, cursor: second.body.nextCursor })
        .expect(200);
      expect(
        [...first.body.items, ...second.body.items, ...third.body.items].map(
          ({ id }: { id: string }) => id,
        ),
      ).toEqual(ids);
      expect(third.body.nextCursor).toBeNull();
    } finally {
      await prisma.$transaction([
        prisma.artistPopularity.deleteMany({ where: { sourceCode } }),
        prisma.artist.deleteMany({ where: { sourceCode } }),
        prisma.dataSource.deleteMany({ where: { code: sourceCode } }),
      ]);
    }
  });

  it('validates the public catalog query and exposes its DTOs in Swagger', async () => {
    const url = '/api/artists';
    for (const query of [
      { q: 'a'.repeat(129) },
      { q: '   ' },
      { limit: 101 },
      { cursor: 'bad' },
      { artistKinds: ['PERSON', 'GROUP', 'GROUP'] },
      { genreIds: Array.from({ length: 21 }, (_, i) => String(i)) },
      { genreIds: 'missing' },
      { sort: 'popularity' },
      { minPopularity: '0' },
      {
        sort: 'popularity',
        sourceCode: 'missing',
        platform: 'test',
        metricCode: 'test',
      },
      {
        minPopularity: '-1',
        sourceCode: 'test',
        platform: 'test',
        metricCode: 'test',
      },
      { unexpected: 'true' },
    ]) {
      await request(server).get(url).query(query).expect(400);
    }
    await request(server).get(url).query({ cityId: 'missing' }).expect(404);
    await request(server).get(url).expect(200);
    const docs = await request(server).get('/api/docs-json').expect(200);
    const operation = docs.body.paths[url].get;
    expect(operation.security).toBeUndefined();
    expect(
      operation.responses['200'].content['application/json'].schema.$ref,
    ).toBe('#/components/schemas/CatalogResponse');
    expect(
      operation.parameters.map(({ name }: { name: string }) => name).sort(),
    ).toEqual([
      'artistKinds',
      'cityId',
      'countryCode',
      'cursor',
      'genreIds',
      'limit',
      'metricCode',
      'minPopularity',
      'platform',
      'q',
      'regionId',
      'sort',
      'sourceCode',
    ]);
  });

  it('serves health and Swagger under /api and protects the starter route', async () => {
    await request(server).get('/').expect(404);
    await request(server).get('/api/health').expect(200, { status: 'ok' });
    await request(server).get('/api').expect(401);
    const docs = await request(server).get('/api/docs-json').expect(200);
    expect(docs.body.paths['/api/health'].get.security).toBeUndefined();
    expect(docs.body.paths['/api'].get.security).toEqual([{ session: [] }]);
  });

  it('allows credentialed CORS only for the configured frontend origin', async () => {
    await request(server)
      .options('/api/auth/sign-in/email')
      .set('Origin', frontendOrigin)
      .set('Access-Control-Request-Method', 'POST')
      .set('Access-Control-Request-Headers', 'content-type')
      .expect(204)
      .expect('Access-Control-Allow-Origin', frontendOrigin)
      .expect('Access-Control-Allow-Credentials', 'true');

    const otherOrigin = 'http://127.0.0.1:4000';
    for (const origin of [otherOrigin, apiOrigin]) {
      const response = await request(server)
        .get('/api/health')
        .set('Origin', origin)
        .expect(200);
      expect(response.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it.each(['google', 'github'])(
    'rejects sign-in with unavailable %s OAuth',
    async (provider) => {
      const response = await request(server)
        .post('/api/auth/sign-in/social')
        .set('Origin', frontendOrigin)
        .send({ provider })
        .expect(404);
      expect(response.body.code).toBe('PROVIDER_NOT_FOUND');
    },
  );

  it('registers, signs in, returns the session and invalidates it on sign-out', async () => {
    const client = request.agent(server);
    const email = `e2e-${randomUUID()}@example.test`;
    const password = randomBytes(16).toString('hex');

    await client.get('/api/auth/get-session').expect(200, 'null');
    const signedUp = await client
      .post('/api/auth/sign-up/email')
      .set('Origin', frontendOrigin)
      .send({ email, password, name: 'E2E User' })
      .expect(200)
      .expect('Access-Control-Allow-Origin', frontendOrigin);
    expect(signedUp.body.user.email).toBe(email);

    await client.get('/api').expect(200, 'Hello World!');
    await client
      .post('/api/auth/sign-out')
      .set('Origin', frontendOrigin)
      .expect(200, { success: true });
    await client.get('/api/auth/get-session').expect(200, 'null');

    const invalid = await client
      .post('/api/auth/sign-in/email')
      .set('Origin', frontendOrigin)
      .send({ email, password: `${password}wrong` })
      .expect(401);
    expect(invalid.body.code).toBe('INVALID_EMAIL_OR_PASSWORD');

    const signedIn = await client
      .post('/api/auth/sign-in/email')
      .set('Origin', frontendOrigin)
      .send({ email, password })
      .expect(200);
    const cookie = (signedIn.get('Set-Cookie') ?? []).find((header) =>
      header.startsWith('better-auth.session_token='),
    );
    expect(cookie).toBeDefined();
    expect(cookie).toMatch(/; HttpOnly/i);
    expect(cookie).toMatch(/; SameSite=Lax/i);
    expect(cookie).toMatch(/; Path=\//i);
    expect(cookie).not.toMatch(/; (Secure\b|Domain=)/i);

    const session = await client.get('/api/auth/get-session').expect(200);
    expect(session.body.user.email).toBe(email);
    expect(session.body.session.userId).toBe(signedUp.body.user.id);
    await client.get('/api').expect(200, 'Hello World!');

    const forbiddenSignOut = await client
      .post('/api/auth/sign-out')
      .set('Origin', 'http://127.0.0.1:4000')
      .expect(403);
    expect(forbiddenSignOut.body.code).toBe('INVALID_ORIGIN');

    await client
      .post('/api/auth/sign-out')
      .set('Origin', frontendOrigin)
      .expect(200, { success: true });
    await client.get('/api').expect(401);
    await client.get('/api/auth/get-session').expect(200, 'null');
    await request(server)
      .get('/api/auth/get-session')
      .set('Cookie', cookie?.split(';')[0] ?? '')
      .expect(200, 'null');
  });
});
