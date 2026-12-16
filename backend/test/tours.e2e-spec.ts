import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { configureHttp, httpOptions } from '../src/http.config.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

async function seed(db: PrismaClient) {
  const sourceCode = `tour-${randomUUID()}`;
  const fact = { sourceCode, observedAt: new Date() };
  await db.dataSource.create({ data: { code: sourceCode, name: 'Tour E2E' } });
  const country = await db.geoArea.create({
    data: { ...fact, kind: 'COUNTRY', name: 'Test country', mapId: sourceCode },
  });
  const region = await db.geoArea.create({
    data: {
      ...fact,
      kind: 'REGION',
      name: 'Test region',
      mapId: `${sourceCode}-region`,
      countryId: country.id,
    },
  });
  const city = await db.geoArea.create({
    data: {
      ...fact,
      kind: 'CITY',
      name: 'Test city',
      mapId: `${sourceCode}-city`,
      countryId: country.id,
      regionId: region.id,
      longitude: 38.23,
      latitude: 55.06,
    },
  });
  const otherCities = Array.from({ length: 9 }, (_, i) => ({
    ...fact,
    kind: 'CITY',
    name: `Test stop ${i}`,
    mapId: `${sourceCode}-stop-${i}`,
    countryId: country.id,
  }));
  const [untagged, empty, ...others] = await db.geoArea
    .createManyAndReturn({
      data: otherCities,
      select: { id: true, mapId: true },
    })
    .then((rows) => rows.sort((a, b) => a.mapId.localeCompare(b.mapId)));

  const person = await db.artist.create({
    data: { ...fact, name: 'Alex', nameKey: 'alex', kind: 'PERSON' },
  });
  const band = await db.artist.create({
    data: { ...fact, name: 'Zeta', nameKey: 'zeta', kind: 'GROUP' },
  });
  const unknown = await db.artist.create({
    data: { ...fact, name: 'Alpha', nameKey: 'alpha' },
  });
  const excluded = await db.artist.create({
    data: { ...fact, name: 'Excluded', nameKey: 'excluded' },
  });
  const link = (
    artistId: number,
    kind: string,
    evidenceKey: string,
    areaId = city.id,
  ) => ({
    ...fact,
    artistId,
    areaId,
    kind,
    evidenceKey,
    evidenceRef: 'fixture',
  });
  await db.artistGeo.createMany({
    data: [
      link(person.id, 'BIRTH', 'birth'),
      link(band.id, 'FORMATION', 'formation'),
      link(band.id, 'BASED_IN', 'base'),
      link(band.id, 'BASED_IN', 'other evidence'),
      link(unknown.id, 'ASSOCIATED_AREA', 'city'),
      link(unknown.id, 'ASSOCIATED_AREA', 'second city', untagged.id),
      link(excluded.id, 'DEATH', 'death'),
      link(excluded.id, 'BASED_IN', 'country', country.id),
    ],
  });
  await db.artistAlias.create({
    data: {
      ...fact,
      artistId: band.id,
      alias: 'Псевдоним Зеты',
      nameKey: 'псевдоним зеты',
    },
  });
  const genre = await db.genre.create({
    data: { ...fact, name: 'Test Rock', code: sourceCode },
  });
  await db.genreTerm.createMany({
    data: ['rock', 'alt-rock'].map((termKey) => ({
      ...fact,
      genreId: genre.id,
      termKey,
      label: termKey,
    })),
  });
  await db.artistGenre.createMany({
    data: ['rock', 'alt-rock'].map((termKey) => ({
      ...fact,
      artistId: band.id,
      termKey,
    })),
  });
  await db.artistResource.createMany({
    data: [
      { kind: 'CONTACT', uri: 'mailto:booking@example.org' },
      { kind: 'CONTACT', uri: 'https://user:pass@example.org/invalid' },
      { kind: 'OFFICIAL_SITE', uri: 'https://example.org/' },
      { kind: 'SOCIAL', uri: 'https://example.org/social' },
      { kind: 'MUSIC_LINK', uri: 'https://example.org/music' },
      ...Array.from({ length: 6 }, (_, index) => ({
        kind: 'SOCIAL',
        uri: `https://example.org/${index}`,
        artistId: person.id,
      })),
    ].map((resource) => ({ ...fact, artistId: band.id, ...resource })),
  });
  return {
    country,
    region,
    city,
    empty,
    untagged,
    others,
    person,
    band,
    unknown,
    genre,
  };
}

describe('Tour Management (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let server: App;
  let db: PrismaClient;
  let data: Awaited<ReturnType<typeof seed>>;
  const statements: string[] = [];
  const preview = '/api/tours/preview';
  const partners = (id = data.city.mapId) => `/api/tours/cities/${id}/partners`;
  const selects = () =>
    statements.filter((sql) => /^\s*(SELECT|WITH)\b/iu.test(sql));

  beforeAll(async () => {
    deployTestMigrations();
    const url = getTestDatabaseUrl();
    vi.stubEnv('DATABASE_URL', url);
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('BETTER_AUTH_URL', 'http://127.0.0.1:5000');
    vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
    vi.stubEnv('SWAGGER_ENABLED', 'true');
    const client = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
      log: [{ emit: 'event', level: 'query' }],
    });
    client.$on('query', ({ query }) => statements.push(query));
    db = client;
    const { AppModule } = await import('../src/app.module.js');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    app = module.createNestApplication<INestApplication<App>>(httpOptions);
    configureHttp(app);
    await app.init();
    server = app.getHttpServer();
    data = await seed(db);
  }, 30000);

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    vi.unstubAllEnvs();
  });

  it('preserves order and revisits, exposes map geography and matches passport and map counts', async () => {
    const { city, country, region, empty, untagged } = data;
    const cityIds = [untagged.mapId, city.mapId, empty.mapId, city.mapId];
    const { body } = await request(server)
      .post(preview)
      .send({ cityIds })
      .expect(200);
    expect(body.geometryType).toBe('ordered-stops');
    expect(
      body.stops.map(({ area }: { area: { id: string } }) => area.id),
    ).toEqual(cityIds);
    const [noTags, main, noData, revisit] = body.stops;
    expect(revisit).toEqual(main);
    expect(main).toMatchObject({
      area: {
        kind: 'city',
        coordinates: [38.23, 55.06],
        countryCode: country.mapId,
        regionId: region.mapId,
        parent: { kind: 'region', id: region.mapId },
      },
      artistCount: 3,
      artistTypes: { group: 1, person: 1, unknown: 1 },
      genres: {
        distinctGenreCount: 1,
        taggedArtistCount: 1,
        coverageRatio: 1 / 3,
        items: [{ id: data.genre.code, artistCount: 1 }],
        hasMore: false,
      },
    });
    expect(noTags).toMatchObject({
      area: {
        coordinates: null,
        parent: { kind: 'country', id: country.mapId },
      },
      artistCount: 1,
      genres: {
        distinctGenreCount: 0,
        taggedArtistCount: 0,
        coverageRatio: 0,
        items: [],
      },
    });
    expect(noData).toMatchObject({
      area: { coordinates: null },
      artistCount: null,
      artistTypes: null,
      genres: null,
    });
    for (const id of new Set(cityIds)) {
      const passport = await request(server)
        .get(`/api/geography/areas/city/${id}/passport`)
        .expect(200);
      const { popularArtists, ...summary } = passport.body;
      expect(popularArtists).toBeNull();
      expect(body.stops[cityIds.indexOf(id)]).toEqual(summary);
    }
    const map = await request(server)
      .get('/api/map/artist-counts')
      .query({ kind: 'city', parentKind: 'country', parentId: country.mapId })
      .expect(200);
    for (const stop of [main, noTags, noData]) {
      expect(map.body.items).toContainEqual({
        kind: 'city',
        id: stop.area.id,
        count: stop.artistCount,
      });
    }
  });

  it('validates preview requests and rejects non-city or missing map IDs', async () => {
    for (const input of [
      {},
      { cityIds: [] },
      { cityIds: [' '] },
      { cityIds: '1' },
      { cityIds: [null] },
      { cityIds: [42] },
      { cityIds: ['a'.repeat(513)] },
      { cityIds: ['я'.repeat(257)] },
      { cityIds: Array(11).fill(data.city.mapId) },
      { cityIds: [data.city.mapId], extra: true },
    ]) {
      await request(server).post(preview).send(input).expect(400);
    }
    const { body } = await request(server)
      .post(preview)
      .send({ cityIds: [data.city.mapId, data.country.mapId, 'absent'] })
      .expect(404);
    expect(body.cityIds).toEqual([data.country.mapId, 'absent']);
    expect(body).toMatchObject({ statusCode: 404, message: 'City not found' });
  });

  it('orders by relationship tier and paginates without duplicates across the boundary', async () => {
    const { band, unknown, person } = data;
    const rows = [];
    let cursor: string | null = null;
    for (let index = 0; index < 3; index++) {
      const { body } = await request(server)
        .get(partners())
        .query({ limit: 1, ...(cursor && { cursor }) })
        .expect(200);
      rows.push(...body.items);
      cursor = body.nextCursor as string | null;
      expect(Boolean(cursor)).toBe(index < 2);
    }
    expect(rows.map(({ id }) => id)).toEqual(
      [band, unknown, person].map(({ id }) => String(id)),
    );
    expect(rows[0]).toMatchObject({
      cityMatch: 'primary',
      cityLinkTypes: ['BASED_IN', 'FORMATION'],
    });
    expect(rows[1]).toMatchObject({ cityMatch: 'primary', links: [] });
    expect(rows[2]).toMatchObject({
      cityMatch: 'additional',
      cityLinkTypes: ['BIRTH'],
    });
    expect(
      rows[0].links.map(({ kind, uri }: { kind: string; uri: string }) => ({
        kind,
        uri,
      })),
    ).toEqual([
      { kind: 'CONTACT', uri: 'mailto:booking@example.org' },
      { kind: 'OFFICIAL_SITE', uri: 'https://example.org/' },
      { kind: 'SOCIAL', uri: 'https://example.org/social' },
    ]);
    expect(rows[2].links).toHaveLength(5);
    expect(
      rows[2].links.every(({ kind }: { kind: string }) => kind === 'SOCIAL'),
    ).toBe(true);
    await request(server)
      .get(partners(data.empty.mapId))
      .expect(200, { items: [], nextCursor: null });
  });

  it('reuses name and alias search, genre and type filters, and validates scope and limits', async () => {
    const { city, band, genre } = data;
    const filter = {
      q: 'ПСЕВДОНИМ',
      genreIds: genre.code,
      artistKinds: 'GROUP',
    };
    const filtered = await request(server)
      .get(partners())
      .query(filter)
      .expect(200);
    expect(filtered.body.items).toHaveLength(1);
    expect(filtered.body.items[0].id).toBe(String(band.id));
    const catalog = await request(server)
      .get('/api/artists')
      .query({ ...filter, cityId: city.mapId })
      .expect(200);
    expect(filtered.body.items.map(({ id }: { id: string }) => id)).toEqual(
      catalog.body.items.map(({ id }: { id: string }) => id),
    );

    for (const [q, count] of [
      ['zeta', 1],
      ['%', 0],
    ] as const) {
      const { body } = await request(server)
        .get(partners())
        .query({ q })
        .expect(200);
      expect(body.items).toHaveLength(count);
    }
    const page = await request(server)
      .get(partners())
      .query({ limit: 1 })
      .expect(200);
    for (const query of [
      { cursor: page.body.nextCursor, q: 'Zeta' },
      { cursor: 'bad' },
      { limit: 51 },
      { limit: 0 },
      { limit: 1.5 },
      { artistKinds: 'OTHER' },
      { genreIds: 'absent' },
      { q: ' ' },
      { sort: 'name' },
    ]) {
      await request(server).get(partners()).query(query).expect(400);
    }
    await request(server).get(partners(data.region.mapId)).expect(404);
    await request(server).get(partners('absent')).expect(404);
    await request(server).get(partners('bad%00id')).expect(400);
  });

  it('keeps SQL request counts flat and reads each response in repeatable read', async () => {
    const { city, empty, untagged, others } = data;
    const transaction = vi.spyOn(db, '$transaction');
    const snapshot = { isolationLevel: 'RepeatableRead' };
    statements.length = 0;
    await request(server)
      .post(preview)
      .send({ cityIds: [city.mapId] })
      .expect(200);
    const single = selects().length;
    expect(single).toBeGreaterThan(0);
    expect(transaction).toHaveBeenNthCalledWith(
      1,
      expect.any(Function),
      snapshot,
    );
    statements.length = 0;
    await request(server)
      .post(preview)
      .send({
        cityIds: [city, empty, untagged, ...others].map(({ mapId }) => mapId),
      })
      .expect(200);
    expect(selects()).toHaveLength(single);
    expect(transaction).toHaveBeenNthCalledWith(
      2,
      expect.any(Function),
      snapshot,
    );

    statements.length = 0;
    await request(server).get(partners()).query({ limit: 1 }).expect(200);
    expect(selects()).toHaveLength(4);
    statements.length = 0;
    await request(server).get(partners()).query({ limit: 50 }).expect(200);
    expect(selects()).toHaveLength(4);
    expect(transaction).toHaveBeenNthCalledWith(
      3,
      expect.any(Function),
      snapshot,
    );
    expect(transaction).toHaveBeenNthCalledWith(
      4,
      expect.any(Function),
      snapshot,
    );
    transaction.mockRestore();
  });

  it('documents both public operations and their schemas in Swagger', async () => {
    const { body } = await request(server).get('/api/docs-json').expect(200);
    expect(body.paths[preview].post).toMatchObject({
      requestBody: {
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/TourPreviewRequest' },
          },
        },
      },
      responses: {
        '200': {
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/TourPreviewResponse' },
            },
          },
        },
      },
    });
    expect(body.paths['/api/tours/cities/{id}/partners'].get).toMatchObject({
      responses: {
        '200': {
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/TourPartnersResponse' },
            },
          },
        },
      },
    });
    expect(body.paths[preview].post.security).toBeUndefined();
    expect(
      body.paths['/api/tours/cities/{id}/partners'].get.security,
    ).toBeUndefined();
  });
});
