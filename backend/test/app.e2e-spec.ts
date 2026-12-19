import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { AnalyticsService } from '../src/analytics/analytics.service.js';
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
    beforeAll(() => vi.useFakeTimers({ toFake: ['performance'] }));
    afterAll(() => vi.useRealTimers());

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

    it('serves analytics publicly and shows the same filtered territorial counts as the map', async () => {
      const filter = {
        kind: 'city',
        parentKind: 'country',
        parentId: countryCode,
        genreIds: [rock, jazz],
        artistKinds: 'GROUP',
      };
      const [rank, map, docs] = await Promise.all([
        request(server)
          .get('/api/analytics/rankings')
          .query({ ...filter, limit: 1 })
          .expect(200),
        request(server).get('/api/map/artist-counts').query(filter).expect(200),
        request(server).get('/api/docs-json').expect(200),
      ]);
      expect(rank.body).toEqual({
        kind: 'city',
        metric: 'artists',
        hasMore: true,
        items: [
          {
            area: { id: cityId, name: 'Test city' },
            artistCount: 1,
            genres: null,
          },
        ],
      });
      expect(map.body.items).toContainEqual({
        kind: 'city',
        id: cityId,
        count: 1,
      });
      expect(map.body.items).toContainEqual({
        kind: 'city',
        id: emptyId,
        count: null,
      });
      expect(docs.body.paths).toMatchObject({
        '/api/analytics/overview': {
          get: { responses: { '200': expect.any(Object) } },
        },
        '/api/analytics/rankings': {
          get: { responses: { '200': expect.any(Object) } },
        },
        '/api/analytics/compare': {
          get: { responses: { '200': expect.any(Object) } },
        },
      });
      const { paths, components } = docs.body;
      const overviewDocs = paths['/api/analytics/overview'].get;
      expect(overviewDocs.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: 'areaKind',
            schema: { type: 'string', enum: ['country', 'region', 'city'] },
          }),
          expect.objectContaining({ name: 'areaId', required: false }),
          expect.objectContaining({
            name: 'includeGenreGeography',
            schema: { type: 'boolean', default: false },
          }),
          expect.objectContaining({
            name: 'summaryGenreIds',
            schema: {
              type: 'array',
              maxItems: 20,
              items: { type: 'string', maxLength: 512 },
            },
          }),
        ]),
      );
      const compareDocs = paths['/api/analytics/compare'].get;
      expect(
        compareDocs.parameters.map(({ name }: { name: string }) => name),
      ).toEqual(
        expect.arrayContaining(['ids', 'kind', 'genreIds', 'artistKinds']),
      );
      expect(
        compareDocs.responses['200'].content['application/json'].examples
          .filtered,
      ).toBeDefined();
      expect(
        overviewDocs.responses['200'].content['application/json'].examples
          .genreGeography,
      ).toBeDefined();
      expect(paths['/api/analytics/rankings'].get.parameters).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            name: 'limit',
            schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 },
          }),
          expect.objectContaining({
            name: 'parentKind',
            schema: { type: 'string', enum: ['country', 'region'] },
          }),
        ]),
      );
      expect(
        components.schemas.OverviewResponse.properties.artistCount.nullable,
      ).toBe(true);
      expect(components.schemas.OverviewGenre.required).toContain(
        'artistShare',
      );
      expect(components.schemas.OverviewGenre.required).not.toContain(
        'cityCount',
      );
      expect(components.schemas.OverviewGenre.required).not.toContain(
        'regionCount',
      );
    });

    it('ranks observed genre diversity with coverage and uses the regional hierarchy', async () => {
      const ranked = await request(server)
        .get('/api/analytics/rankings')
        .query({
          kind: 'city',
          parentKind: 'region',
          parentId: regionId,
          metric: 'genres',
        })
        .expect(200);
      expect(ranked.body).toEqual({
        kind: 'city',
        metric: 'genres',
        hasMore: false,
        items: [
          {
            area: { id: cityId, name: 'Test city' },
            artistCount: 2,
            genres: {
              taggedArtistCount: 2,
              coverageRatio: 1,
              distinctGenreCount: 2,
            },
          },
        ],
      });
    });

    it('compares in request order and aligns observed and unavailable genre counts', async () => {
      const comparison = await request(server)
        .get('/api/analytics/compare')
        .query({
          kind: 'city',
          ids: [directId, emptyId, cityId],
        })
        .expect(200);
      expect(comparison.body.genreAxis).toEqual([
        { id: jazz, name: 'Jazz' },
        { id: rock, name: 'Rock' },
      ]);
      expect(
        comparison.body.items.map(
          (item: { area: { id: string } }) => item.area.id,
        ),
      ).toEqual([directId, emptyId, cityId]);
      expect(comparison.body.items[0]).toMatchObject({
        artistCount: 2,
        artistTypes: { group: 1, person: 0, unknown: 1 },
        artistTypeShares: { group: 0.5, person: 0, unknown: 0.5 },
        genreSeries: [
          { artistCount: 1, artistShare: 0.5 },
          { artistCount: 2, artistShare: 1 },
        ],
      });
      expect(comparison.body.items[1]).toMatchObject({
        artistCount: null,
        artistTypes: null,
        artistTypeShares: null,
        genres: null,
        genreSeries: [
          { artistCount: null, artistShare: null },
          { artistCount: null, artistShare: null },
        ],
      });
      const passport = await request(server)
        .get(`/api/geography/areas/city/${cityId}/passport`)
        .expect(200);
      expect(comparison.body.items[2]).toMatchObject({
        artistCount: passport.body.artistCount,
        artistTypes: passport.body.artistTypes,
        genres: {
          distinctGenreCount: passport.body.genres.distinctGenreCount,
          taggedArtistCount: passport.body.genres.taggedArtistCount,
          coverageRatio: passport.body.genres.coverageRatio,
          items: passport.body.genres.items,
        },
      });
    });

    it('applies the same analytics filters to every compared territory', async () => {
      const ids = [cityId, directId, emptyId];
      const filter = { genreIds: [rock, jazz, jazz], artistKinds: 'GROUP' };
      const [comparison, map] = await Promise.all([
        request(server)
          .get('/api/analytics/compare')
          .query({ kind: 'city', ids, ...filter })
          .expect(200),
        request(server)
          .get('/api/map/artist-counts')
          .query({
            kind: 'city',
            parentKind: 'country',
            parentId: countryCode,
            ...filter,
          })
          .expect(200),
      ]);
      expect(
        comparison.body.items.map(
          (item: { area: { id: string }; artistCount: number | null }) => ({
            kind: 'city',
            id: item.area.id,
            count: item.artistCount,
          }),
        ),
      ).toEqual(
        ids.map((id) =>
          map.body.items.find((item: { id: string }) => item.id === id),
        ),
      );
      expect(comparison.body.genreAxis).toEqual([
        { id: jazz, name: 'Jazz' },
        { id: rock, name: 'Rock' },
      ]);
      expect(comparison.body.items[0].genreSeries).toEqual([
        { artistCount: 1, artistShare: 1 },
        { artistCount: 1, artistShare: 1 },
      ]);
      expect(comparison.body.items[2].genreSeries).toEqual([
        { artistCount: null, artistShare: null },
        { artistCount: null, artistShare: null },
      ]);
      const reversed = await request(server)
        .get('/api/analytics/compare')
        .query({ kind: 'city', ids: [...ids].reverse(), ...filter })
        .expect(200);
      expect(reversed.body.items).toEqual([...comparison.body.items].reverse());
      const noMatches = await request(server)
        .get('/api/analytics/compare')
        .query({ kind: 'city', ids, artistKinds: 'PERSON', genreIds: rock })
        .expect(200);
      expect(noMatches.body.genreAxis).toEqual([]);
      expect(
        noMatches.body.items.map(
          (item: { artistCount: number | null }) => item.artistCount,
        ),
      ).toEqual([null, null, null]);
    });

    it('counts unique observed cities, regions and genre shares in an overview slice', async () => {
      const query = { areaKind: 'country', areaId: countryCode };
      const overview = () => request(server).get('/api/analytics/overview');
      const [plain, passport] = await Promise.all([
        overview().query(query).expect(200),
        request(server)
          .get(`/api/geography/areas/country/${countryCode}/passport`)
          .expect(200),
      ]);
      expect(plain.body.artistCount).toBe(passport.body.artistCount);
      expect(plain.body.artistTypes).toEqual(passport.body.artistTypes);
      expect(plain.body.genres).toMatchObject({
        distinctGenreCount: passport.body.genres.distinctGenreCount,
        taggedArtistCount: passport.body.genres.taggedArtistCount,
        coverageRatio: passport.body.genres.coverageRatio,
        items: [
          { id: jazz, artistCount: 2, artistShare: 2 / 3 },
          { id: rock, artistCount: 2, artistShare: 2 / 3 },
        ],
      });
      expect(plain.body.genres.items[0]).not.toHaveProperty('cityCount');
      expect(plain.body.genres.items[0]).not.toHaveProperty('regionCount');

      const withGeography = await overview()
        .query({ ...query, includeGenreGeography: true })
        .expect(200);
      expect(withGeography.body.geography).toEqual({
        withConfirmedGeography: 3,
        withoutConfirmedGeography: 0,
        countries: 1,
        regions: 1,
        cities: 2,
      });
      expect(withGeography.body.genres.items).toMatchObject([
        { id: jazz, artistCount: 2, cityCount: 2, regionCount: 1 },
        { id: rock, artistCount: 2, cityCount: 2, regionCount: 1 },
      ]);

      const selected = await overview()
        .query({
          ...query,
          genreIds: [jazz, rock],
          artistKinds: 'PERSON',
          summaryGenreIds: [rock, jazz, jazz],
          includeGenreGeography: true,
        })
        .expect(200);
      expect(selected.body).toMatchObject({
        artistCount: 1,
        artistTypes: { group: 0, person: 1, unknown: 0 },
        genres: {
          distinctGenreCount: 1,
          taggedArtistCount: 1,
          coverageRatio: 1,
          items: [
            {
              id: jazz,
              artistCount: 1,
              artistShare: 1,
              cityCount: 1,
              regionCount: 1,
            },
            {
              id: rock,
              artistCount: 0,
              artistShare: 0,
              cityCount: 0,
              regionCount: 0,
            },
          ],
        },
      });
      const direct = await overview()
        .query({
          areaKind: 'city',
          areaId: directId,
          artistKinds: 'GROUP',
          includeGenreGeography: true,
        })
        .expect(200);
      expect(direct.body.artistCount).toBe(1);
      expect(direct.body.genres.items).toMatchObject([
        { id: jazz, cityCount: 1, regionCount: 0 },
        { id: rock, cityCount: 1, regionCount: 0 },
      ]);
      const empty = await overview()
        .query({
          areaKind: 'city',
          areaId: directId,
          artistKinds: 'PERSON',
          includeGenreGeography: true,
        })
        .expect(200);
      expect(empty.body).toEqual({
        artistCount: null,
        artistTypes: null,
        geography: null,
        genres: null,
      });
      const world = await overview()
        .query({
          genreIds: jazz,
          artistKinds: 'PERSON',
          includeGenreGeography: true,
        })
        .expect(200);
      expect(world.body).toMatchObject({
        artistCount: 1,
        geography: { countries: 1, regions: 1, cities: 1 },
        genres: {
          items: [
            {
              id: jazz,
              artistCount: 1,
              artistShare: 1,
              cityCount: 1,
              regionCount: 1,
            },
          ],
        },
      });
      const exactEmpty = await overview()
        .query({ genreIds: rock, artistKinds: 'PERSON' })
        .expect(200);
      expect(exactEmpty.body).toEqual({
        artistCount: 0,
        artistTypes: null,
        geography: null,
        genres: null,
      });
    });

    it('counts unique artists globally even when a confirmed link adds a second country', async () => {
      if (!prisma) throw new Error('Expected the app database');
      const overview = () =>
        request(server).get('/api/analytics/overview').expect(200);
      const before = (await overview()).body;
      const base = { sourceCode, observedAt: new Date() };
      const area = await prisma.geoArea.create({
        data: {
          ...base,
          kind: 'COUNTRY',
          mapId: `${sourceCode}-second`,
          name: 'Second country',
        },
      });
      const link = {
        artistId: solo,
        sourceCode,
        evidenceKey: 'analytics-second-country',
      };
      try {
        await prisma.artistGeo.create({
          data: {
            ...base,
            ...link,
            areaId: area.id,
            kind: 'BASED_IN',
            evidenceRef: 'test',
          },
        });
        expect((await overview()).body).toEqual(before);
        vi.advanceTimersByTime(30_000);
        const after = (await overview()).body;
        expect(after).toEqual({
          ...before,
          geography: {
            ...before.geography,
            countries: before.geography.countries + 1,
          },
        });
        expect(after.artistCount).toBe(await prisma.artist.count());
        expect(
          after.geography.withConfirmedGeography +
            after.geography.withoutConfirmedGeography,
        ).toBe(after.artistCount);
        const secondOverview = await request(server)
          .get('/api/analytics/overview')
          .query({
            areaKind: 'country',
            areaId: area.mapId,
            includeGenreGeography: true,
          })
          .expect(200);
        expect(secondOverview.body).toMatchObject({
          artistCount: 1,
          geography: { countries: 1, regions: 0, cities: 0 },
          genres: {
            items: [{ id: jazz, artistCount: 1, cityCount: 0, regionCount: 0 }],
          },
        });
        const compared = await request(server)
          .get('/api/analytics/compare')
          .query({
            kind: 'country',
            ids: [countryCode, area.mapId],
          })
          .expect(200);
        expect(compared.body.items[0]).toMatchObject({
          artistCount: 3,
          genres: {
            distinctGenreCount: 2,
            taggedArtistCount: 3,
            coverageRatio: 1,
          },
        });
        expect(compared.body.items[1]).toMatchObject({
          artistCount: 1,
          genres: { distinctGenreCount: 1, taggedArtistCount: 1 },
          genreSeries: [
            { artistCount: 1, artistShare: 1 },
            { artistCount: 0, artistShare: 0 },
          ],
        });
      } finally {
        await prisma.artistGeo.deleteMany({ where: link });
        await prisma.geoArea.delete({ where: { id: area.id } });
      }
    });

    it('rejects invalid analytics filters, mismatched levels and comparison bounds', async () => {
      const invalid = [
        ['overview', { areaKind: 'city' }, 400],
        ['overview', { areaId: countryCode }, 400],
        ['overview', { areaKind: 'region', areaId: countryCode }, 404],
        ['overview', { genreIds: 'missing' }, 400],
        ['overview', { summaryGenreIds: 'missing' }, 400],
        [
          'overview',
          { summaryGenreIds: Array.from({ length: 21 }, () => jazz) },
          400,
        ],
        ['overview', { includeGenreGeography: 'yes' }, 400],
        ['rankings', { kind: 'city', parentId: countryCode }, 400],
        [
          'rankings',
          { kind: 'city', parentKind: 'city', parentId: directId },
          400,
        ],
        [
          'rankings',
          { kind: 'country', parentKind: 'country', parentId: countryCode },
          400,
        ],
        [
          'rankings',
          { kind: 'city', parentKind: 'country', parentId: 'missing' },
          404,
        ],
        ['rankings', { kind: 'city', genreIds: 'missing' }, 400],
        ['rankings', { kind: 'city', artistKinds: 'CHOIR' }, 400],
        ['rankings', { kind: 'city', metric: 'popularity' }, 400],
        ['rankings', { kind: 'city', limit: 51 }, 400],
        ['compare', { kind: 'city', ids: cityId }, 400],
        ['compare', { kind: 'city', ids: [cityId, cityId] }, 400],
        ['compare', { kind: 'city', ids: [cityId, ' '] }, 400],
        ['compare', { kind: 'city', ids: [cityId, countryCode] }, 404],
        [
          'compare',
          { kind: 'city', ids: [cityId, directId], genreIds: 'missing' },
          400,
        ],
        [
          'compare',
          { kind: 'city', ids: [cityId, directId], artistKinds: 'CHOIR' },
          400,
        ],
        [
          'compare',
          {
            kind: 'city',
            ids: Array.from({ length: 6 }, (_, index) => String(index)),
          },
          400,
        ],
      ] as const;
      for (const [path, query, status] of invalid)
        await request(server)
          .get(`/api/analytics/${path}`)
          .query(query)
          .expect(status);
    });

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

    it('serves passports at all levels with the same unique counts as the map', async () => {
      const base = '/api/geography/areas';
      for (const [kind, id, typeCounts] of [
        ['country', countryCode, { group: 1, person: 1, unknown: 1 }],
        ['region', regionId, { group: 1, person: 1, unknown: 0 }],
        ['city', cityId, { group: 1, person: 1, unknown: 0 }],
        ['city', directId, { group: 1, person: 0, unknown: 1 }],
        ['city', emptyId, null],
      ] as const) {
        const scope =
          kind === 'country'
            ? {}
            : {
                parentKind: 'country',
                parentId: countryCode,
              };
        const map = await request(server)
          .get('/api/map/artist-counts')
          .query({ kind, limit: 1000, ...scope })
          .expect(200);
        const item = (
          map.body.items as { id: string; count: number | null }[]
        ).find((area) => area.id === id);
        expect(item).toBeDefined();
        const passport = await request(server)
          .get(`${base}/${kind}/${id}/passport`)
          .expect(200);
        expect(passport.body).toMatchObject({
          area: { kind, id, countryCode },
          artistCount: item?.count,
          artistTypes: typeCounts,
          popularArtists: null,
        });
        if (typeCounts) {
          expect(item?.count).toBe(
            typeCounts.group + typeCounts.person + typeCounts.unknown,
          );
        } else {
          expect(passport.body.genres).toBeNull();
        }
      }

      const country = await request(server)
        .get(`${base}/country/${countryCode}/passport`)
        .expect(200);
      expect(country.body.genres).toEqual({
        distinctGenreCount: 2,
        taggedArtistCount: 3,
        coverageRatio: 1,
        items: [
          { id: jazz, name: 'Jazz', artistCount: 2 },
          { id: rock, name: 'Rock', artistCount: 2 },
        ],
        hasMore: false,
      });
    });

    it('ranks measured artists for just one explicit metric, including a confirmed zero', async () => {
      const url = `/api/geography/areas/country/${countryCode}/passport`;
      const metric = { sourceCode, platform: 'test', metricCode: 'listeners' };
      const passport = await request(server).get(url).query(metric).expect(200);
      expect(passport.body.popularArtists).toEqual({
        metric,
        items: [
          {
            id: String(group),
            name: 'Band',
            kind: 'GROUP',
            value: '999999999999999999.000001',
            measuredAt: null,
            observedAt: expect.any(String),
          },
          {
            id: String(solo),
            name: 'Person',
            kind: 'PERSON',
            value: '999999999999999999.000001',
            measuredAt: null,
            observedAt: expect.any(String),
          },
          {
            id: String(unclassified),
            name: 'Unclassified',
            kind: null,
            value: '0',
            measuredAt: null,
            observedAt: expect.any(String),
          },
        ],
      });
      for (const platform of ['other', 'without-observations']) {
        const result = await request(server)
          .get(url)
          .query({ ...metric, platform })
          .expect(200);
        expect(result.body).toMatchObject({
          artistCount: 3,
          popularArtists: null,
        });
      }
    });

    it('ranks only immediate children, filters before ranking, and caps the response', async () => {
      const path = '/api/geography/areas';
      const country = `${path}/country/${countryCode}/passport/children`;
      const region = `${path}/region/${regionId}/passport/children`;
      const base = await request(server).get(country).expect(200);
      expect(base.body).toEqual({
        childrenCount: 3,
        items: [
          {
            area: expect.objectContaining({ kind: 'region', id: regionId }),
            artistCount: 2,
          },
          {
            area: expect.objectContaining({ kind: 'city', id: directId }),
            artistCount: 2,
          },
          {
            area: expect.objectContaining({ kind: 'city', id: emptyId }),
            artistCount: null,
          },
        ],
        hasMore: false,
      });
      const filtered = await request(server)
        .get(country)
        .query({ genreIds: [rock, rock], limit: 1 })
        .expect(200);
      expect(filtered.body).toEqual({
        childrenCount: 3,
        items: [
          { area: expect.objectContaining({ id: directId }), artistCount: 2 },
        ],
        hasMore: true,
      });
      const regionCities = await request(server)
        .get(region)
        .query({ genreIds: [rock, jazz] })
        .expect(200);
      expect(regionCities.body).toEqual({
        childrenCount: 1,
        items: [
          { area: expect.objectContaining({ id: cityId }), artistCount: 2 },
        ],
        hasMore: false,
      });
      await request(server)
        .get(`${path}/city/${cityId}/passport/children`)
        .expect(200, { childrenCount: 0, items: [], hasMore: false });
    });

    it('validates passport and child rank parameters', async () => {
      const base = '/api/geography/areas';
      const url = `${base}/country/${countryCode}/passport`;
      await request(server).get(url).query({ sourceCode }).expect(400);
      await request(server)
        .get(url)
        .query({
          sourceCode,
          platform: ['one', 'two'],
          metricCode: 'listeners',
        })
        .expect(400);
      await request(server).get(url).query({ unexpected: 'value' }).expect(400);
      await request(server)
        .get(`${base}/district/${countryCode}/passport`)
        .expect(400);
      await request(server)
        .get(`${base}/city/${regionId}/passport`)
        .expect(404);
      await request(server)
        .get(`${base}/region/missing/passport/children`)
        .expect(404);
      await request(server)
        .get(`${url}/children`)
        .query({ limit: 51 })
        .expect(400);
      await request(server)
        .get(`${url}/children`)
        .query({ limit: 0 })
        .expect(400);
      await request(server)
        .get(`${url}/children`)
        .query({ genreIds: 'missing' })
        .expect(400);
      await request(server)
        .get(`${url}/children`)
        .query({ genreIds: Array.from({ length: 21 }, () => rock) })
        .expect(400);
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
        const passport = await request(server)
          .get(`/api/geography/areas/city/${directId}/passport`)
          .expect(200);
        expect(passport.body).toMatchObject({
          artistCount: 3,
          artistTypes: { group: 1, person: 0, unknown: 2 },
          genres: { taggedArtistCount: 2, coverageRatio: 2 / 3 },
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
        '/api/geography/areas/{kind}/{id}/passport',
        '/api/geography/areas/{kind}/{id}/passport/children',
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

    it('reports observed zero genre coverage and limits the genre and popularity lists', async () => {
      if (!prisma) throw new Error('Expected the app database');
      const { id: areaId } = await prisma.geoArea.findUniqueOrThrow({
        where: { kind_mapId: { kind: 'CITY', mapId: emptyId } },
        select: { id: true },
      });
      const observedAt = new Date();
      const base = { sourceCode, observedAt };
      const link = {
        ...base,
        areaId,
        kind: 'ASSOCIATED_AREA',
        evidenceRef: 'test',
        evidenceKey: 'passport-limits',
      };
      const url = `/api/geography/areas/city/${emptyId}/passport`;

      await prisma.artistGeo.create({
        data: { ...link, artistId: emptyArtist },
      });
      const untagged = await request(server).get(url).expect(200);
      expect(untagged.body).toMatchObject({
        artistCount: 1,
        artistTypes: { group: 0, person: 0, unknown: 1 },
        genres: {
          distinctGenreCount: 0,
          taggedArtistCount: 0,
          coverageRatio: 0,
          items: [],
          hasMore: false,
        },
      });
      const compared = await request(server)
        .get('/api/analytics/compare')
        .query({ kind: 'city', ids: [cityId, emptyId] })
        .expect(200);
      expect(compared.body.items[1]).toMatchObject({
        artistCount: 1,
        genres: {
          distinctGenreCount: 0,
          taggedArtistCount: 0,
          coverageRatio: 0,
        },
        genreSeries: [
          { artistCount: 0, artistShare: 0 },
          { artistCount: 0, artistShare: 0 },
        ],
      });

      const metric = { sourceCode, platform: 'test', metricCode: 'limits' };
      await prisma.$transaction(async (tx) => {
        const artists = await tx.artist.createManyAndReturn({
          data: Array.from({ length: 11 }, (_, i) => ({
            ...base,
            name: `Extra ${i}`,
            nameKey: `extra ${i}`,
          })),
          select: { id: true },
        });
        await tx.artistGeo.createMany({
          data: artists.map(({ id }) => ({ ...link, artistId: id })),
        });
        await tx.artistPopularity.createMany({
          data: artists.map(({ id }, index) => ({
            ...metric,
            observedAt,
            measuredAt: observedAt,
            artistId: id,
            value: index,
          })),
        });
        const genres = await tx.genre.createManyAndReturn({
          data: Array.from({ length: 21 }, (_, i) => {
            const name = `genre-${String(i).padStart(2, '0')}`;
            return { ...base, code: `${sourceCode}-${name}`, name };
          }),
          select: { id: true, name: true },
        });
        await tx.genreTerm.createMany({
          data: genres.map(({ id, name }) => ({
            ...base,
            genreId: id,
            termKey: name,
            label: name,
          })),
        });
        await tx.artistGenre.createMany({
          data: [...genres.map(({ name }) => name), 'jazz'].map((termKey) => ({
            ...base,
            artistId: emptyArtist,
            termKey,
          })),
        });
      });

      const bounded = await request(server).get(url).query(metric).expect(200);
      expect(bounded.body).toMatchObject({
        artistCount: 12,
        genres: {
          distinctGenreCount: 22,
          taggedArtistCount: 1,
          coverageRatio: 1 / 12,
          hasMore: true,
        },
      });
      expect(bounded.body.genres.items).toHaveLength(20);
      expect(bounded.body.genres.items[19]).toMatchObject({
        name: 'genre-19',
        artistCount: 1,
      });
      const ranked = bounded.body.popularArtists.items as {
        value: string;
        measuredAt: string;
      }[];
      expect(ranked.map(({ value }) => value)).toEqual([
        '10',
        '9',
        '8',
        '7',
        '6',
        '5',
        '4',
        '3',
        '2',
        '1',
      ]);
      expect(ranked[0].measuredAt).toBe(observedAt.toISOString());
      vi.advanceTimersByTime(30_000);
      const top = await request(server)
        .get('/api/analytics/compare')
        .query({ kind: 'city', ids: [cityId, emptyId] })
        .expect(200);
      expect(top.body.items[1].genres.items).toHaveLength(5);
      expect(top.body.genreAxis).toHaveLength(7);
      const jazzIndex = top.body.genreAxis.findIndex(
        ({ id }: { id: string }) => id === jazz,
      );
      expect(top.body.items[1].genreSeries[jazzIndex]).toEqual({
        artistCount: 1,
        artistShare: 1 / 12,
      });
      const overview = await request(server)
        .get('/api/analytics/overview')
        .expect(200);
      expect(overview.body.genres.items).toHaveLength(20);
      const scopedQuery = { areaKind: 'city', areaId: emptyId };
      const defaultRows = await request(server)
        .get('/api/analytics/overview')
        .query(scopedQuery)
        .expect(200);
      const outsideTop = `${sourceCode}-genre-20`;
      expect(defaultRows.body.genres.items).not.toContainEqual(
        expect.objectContaining({ id: outsideTop }),
      );
      const explicitRows = await request(server)
        .get('/api/analytics/overview')
        .query({ ...scopedQuery, summaryGenreIds: outsideTop })
        .expect(200);
      expect(explicitRows.body).toEqual({
        ...defaultRows.body,
        genres: {
          ...defaultRows.body.genres,
          items: [
            {
              id: outsideTop,
              name: 'genre-20',
              artistCount: 1,
              artistShare: 1 / 12,
            },
          ],
        },
      });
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
      const clarifiedId = ids.at(-1);
      await prisma.artist.update({
        where: { id: Number(clarifiedId) },
        data: { disambiguation: 'A different artist' },
      });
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
          disambiguation: null,
          imageUrl: null,
          imageAttribution: null,
          genres: [],
          geography: [],
          popularity: [],
          links: [],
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
        expect(next.body.items).toContainEqual(
          expect.objectContaining({
            id: clarifiedId,
            disambiguation: 'A different artist',
          }),
        );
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
    const card = docs.body.components.schemas.CatalogListArtist;
    expect(card.required).toContain('disambiguation');
    expect(card.properties.disambiguation).toMatchObject({
      type: 'string',
      nullable: true,
    });
    const sort = operation.parameters.find(
      ({ name }: { name: string }) => name === 'sort',
    );
    expect(sort.description).toContain('catalog priority order');
    expect(sort.schema.enum).toEqual(['name', 'popularity']);
    expect(
      operation.parameters.map(({ name }: { name: string }) => name).sort(),
    ).toEqual([
      'artistKinds',
      'cityId',
      'countryCode',
      'cursor',
      'genreIds',
      'hasContacts',
      'hasMusicLinks',
      'hasRecordings',
      'hasSocialLinks',
      'includeTotal',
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
