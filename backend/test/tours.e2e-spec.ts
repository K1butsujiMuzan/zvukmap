import { createHash, randomBytes, randomUUID } from 'node:crypto';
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
    const catalog = body.paths['/api/artists'].get;
    const cityPartners = body.paths['/api/tours/cities/{id}/partners'].get;
    for (const [operation, schema, filters] of [
      [
        catalog,
        'CatalogResponse',
        [
          'hasContacts',
          'hasMusicLinks',
          'hasRecordings',
          'hasSocialLinks',
          'includeTotal',
        ],
      ],
      [cityPartners, 'TourPartnersResponse', ['hasContacts', 'includeTotal']],
    ] as const) {
      expect(operation.security).toBeUndefined();
      expect(
        operation.parameters
          .filter(
            ({ name }: { name: string }) =>
              name.startsWith('has') || name === 'includeTotal',
          )
          .map(({ name }: { name: string }) => name)
          .sort(),
      ).toEqual(filters);
      for (const name of filters) {
        expect(operation.parameters).toContainEqual(
          expect.objectContaining({
            name,
            required: false,
            schema: expect.objectContaining({ type: 'boolean' }),
          }),
        );
      }
      expect(operation.parameters).toContainEqual(
        expect.objectContaining({
          name: 'limit',
          schema: expect.objectContaining({ type: 'integer' }),
        }),
      );
      expect(
        operation.responses['200'].content['application/json'].examples.empty
          .value,
      ).toMatchObject({ items: [], nextCursor: null });
      expect(
        operation.responses['400'].content['application/json'].schema.properties
          .message.oneOf,
      ).toHaveLength(2);
      expect(
        operation.responses['404'].content['application/json'].schema.properties
          .message.type,
      ).toBe('string');
      expect(body.components.schemas[schema].required).not.toContain(
        'totalCount',
      );
      expect(body.components.schemas[schema].properties).toMatchObject({
        nextCursor: { type: 'string', nullable: true },
        totalCount: { type: 'integer', minimum: 0 },
      });
    }
    expect(
      body.components.schemas.CatalogListArtist.properties.links.maxItems,
    ).toBe(10);
    expect(body.components.schemas.CatalogLink.properties.label).toMatchObject({
      nullable: true,
      type: 'string',
    });
    expect(
      body.components.schemas.ArtistDetail.properties.links.items.$ref,
    ).toBe('#/components/schemas/ArtistLink');
  });

  it('filters both lists by publishable data and counts all distinct matches before pagination', async () => {
    const fact = { sourceCode: data.city.sourceCode, observedAt: new Date() };
    const secondSource = `${fact.sourceCode}-duplicate`;
    await db.dataSource.create({
      data: { code: secondSource, name: 'Second test source' },
    });
    const cityId = `${fact.sourceCode}-presence`;
    const city = await db.geoArea.create({
      data: {
        ...fact,
        kind: 'CITY',
        name: 'Presence test',
        mapId: cityId,
        countryId: data.country.id,
      },
    });
    const createArtist = (name: string) =>
      db.artist.create({
        data: { ...fact, name, nameKey: name.toLowerCase(), kind: 'GROUP' },
      });
    const invalid = await createArtist('Aaron');
    const a = await createArtist('Bea');
    const b = await createArtist('Cam');
    const empty = await createArtist('Dan');
    await db.artistGeo.createMany({
      data: [invalid, a, b, empty, a].map(({ id }, index) => ({
        ...fact,
        areaId: city.id,
        artistId: id,
        kind: 'BASED_IN',
        evidenceKey: `presence-${index}`,
        evidenceRef: 'fixture',
      })),
    });
    const recording = await db.recording.create({
      data: { ...fact, title: 'Test recording' },
    });
    await db.recordingArtist.createMany({
      data: [
        { ...fact, artistId: a.id, recordingId: recording.id },
        {
          ...fact,
          sourceCode: secondSource,
          artistId: a.id,
          recordingId: recording.id,
        },
        { ...fact, artistId: b.id, recordingId: recording.id },
      ],
    });
    await db.artistResource.createMany({
      data: [
        {
          artistId: invalid.id,
          kind: 'CONTACT',
          uri: 'https://user:pass@example.org/private',
        },
        {
          artistId: invalid.id,
          kind: 'MUSIC_LINK',
          uri: 'https://example.org:99999/bad',
        },
        {
          artistId: invalid.id,
          kind: 'SOCIAL',
          uri: 'https://999.999.999.999/invalid',
        },
        {
          artistId: invalid.id,
          kind: 'OFFICIAL_SITE',
          uri: 'https://example.org',
        },
        {
          artistId: a.id,
          kind: 'CONTACT',
          uri: 'https://example.org:8443/contact',
        },
        {
          artistId: b.id,
          kind: 'CONTACT',
          uri: 'mailto:booking+tour@example.org',
        },
        {
          artistId: a.id,
          kind: 'SOCIAL',
          uri: 'https://música.example/profile',
        },
        { artistId: b.id, kind: 'SOCIAL', uri: 'https://example.org/profile' },
        {
          artistId: b.id,
          kind: 'MUSIC_LINK',
          uri: 'https://example.org/music',
        },
        ...Array.from({ length: 6 }, (_, index) => ({
          artistId: a.id,
          kind: 'MUSIC_LINK',
          uri: `https://example.org/music/${index}`,
        })),
        {
          artistId: a.id,
          kind: 'MUSIC_LINK',
          uri: 'https://example.org/music/0',
          sourceCode: secondSource,
        },
      ].map((row) => ({ ...fact, ...row })),
    });
    const filters = {
      hasRecordings: 'true',
      hasMusicLinks: 'true',
      hasSocialLinks: 'true',
      hasContacts: 'true',
    };
    const catalogUrl = '/api/artists';
    const first = await request(server)
      .get(catalogUrl)
      .query({
        cityId,
        artistKinds: 'GROUP',
        ...filters,
        includeTotal: true,
        limit: 1,
      })
      .expect(200);
    expect(first.body).toMatchObject({
      totalCount: 2,
      items: [{ id: String(a.id) }],
    });
    expect(
      first.body.items[0].links.map(({ uri }: { uri: string }) => uri),
    ).toEqual([
      ...Array.from(
        { length: 5 },
        (_, index) => `https://example.org/music/${index}`,
      ),
      'https://música.example/profile',
    ]);
    const next = await request(server)
      .get(catalogUrl)
      .query({
        cityId,
        artistKinds: 'GROUP',
        ...filters,
        includeTotal: true,
        cursor: first.body.nextCursor,
      })
      .expect(200);
    expect(next.body).toMatchObject({
      totalCount: 2,
      nextCursor: null,
      items: [{ id: String(b.id) }],
    });
    await request(server)
      .get(catalogUrl)
      .query({
        cityId,
        artistKinds: 'GROUP',
        ...filters,
        hasContacts: false,
        cursor: first.body.nextCursor,
      })
      .expect(400);

    for (const key of Object.keys(filters)) {
      const { body } = await request(server)
        .get(catalogUrl)
        .query({ cityId, [key]: false, includeTotal: true })
        .expect(200);
      expect(body.totalCount).toBe(2);
      expect(body.items.map(({ id }: { id: string }) => id)).toEqual([
        String(invalid.id),
        String(empty.id),
      ]);
    }
    const { body: noMatches } = await request(server)
      .get(catalogUrl)
      .query({ cityId, ...filters, q: 'aaron', includeTotal: true })
      .expect(200);
    expect(noMatches).toEqual({ items: [], nextCursor: null, totalCount: 0 });
    const alias = `presence ${cityId}`;
    await db.artistAlias.create({
      data: { ...fact, artistId: a.id, alias, nameKey: alias },
    });
    const { body: byAlias } = await request(server)
      .get(catalogUrl)
      .query({ q: alias, hasContacts: true, includeTotal: true })
      .expect(200);
    expect(byAlias.totalCount).toBe(1);
    expect(byAlias.items.map(({ id }: { id: string }) => id)).toEqual([
      String(a.id),
    ]);
    const metric = {
      sourceCode: fact.sourceCode,
      platform: 'test',
      metricCode: 'test',
    };
    await db.artistPopularity.create({
      data: {
        ...metric,
        observedAt: fact.observedAt,
        artistId: b.id,
        value: '10',
      },
    });
    const { body: popularity } = await request(server)
      .get(catalogUrl)
      .query({
        cityId,
        ...filters,
        ...metric,
        sort: 'popularity',
        includeTotal: true,
      })
      .expect(200);
    expect(popularity.totalCount).toBe(2);
    expect(popularity.items.map(({ id }: { id: string }) => id)).toEqual([
      String(b.id),
      String(a.id),
    ]);
    const { body: minimum } = await request(server)
      .get(catalogUrl)
      .query({
        cityId,
        ...filters,
        ...metric,
        minPopularity: '10',
        includeTotal: true,
      })
      .expect(200);
    expect(minimum.totalCount).toBe(1);
    expect(minimum.items.map(({ id }: { id: string }) => id)).toEqual([
      String(b.id),
    ]);
    const { body: detail } = await request(server)
      .get(`${catalogUrl}/${a.id}`)
      .expect(200);
    expect(
      detail.links.filter(
        ({ kind }: { kind: string }) => kind === 'MUSIC_LINK',
      ),
    ).toHaveLength(7);
    expect(detail.links).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: 'CONTACT' })]),
    );
    const { body: recordings } = await request(server)
      .get(`${catalogUrl}/${a.id}/recordings`)
      .expect(200);
    expect(recordings.items).toHaveLength(1);

    const { body: withContacts } = await request(server)
      .get(partners(cityId))
      .query({ hasContacts: true, includeTotal: true, limit: 1 })
      .expect(200);
    expect(withContacts).toMatchObject({
      totalCount: 2,
      items: [
        {
          links: [
            expect.objectContaining({
              uri: 'https://example.org:8443/contact',
            }),
            expect.objectContaining({ kind: 'SOCIAL' }),
          ],
        },
      ],
    });
    statements.length = 0;
    const { body: remainder } = await request(server)
      .get(partners(cityId))
      .query({ hasContacts: true, cursor: withContacts.nextCursor })
      .expect(200);
    expect(remainder.items.map(({ id }: { id: string }) => id)).toEqual([
      String(b.id),
    ]);
    expect(remainder).not.toHaveProperty('totalCount');
    expect(selects().some((sql) => sql.includes(' AS total'))).toBe(false);
    const { body: withoutContacts } = await request(server)
      .get(partners(cityId))
      .query({ hasContacts: false, includeTotal: true })
      .expect(200);
    expect(withoutContacts.totalCount).toBe(2);
    expect(
      withoutContacts.items.every(({ links }: { links: { kind: string }[] }) =>
        links.every(({ kind }) => kind !== 'CONTACT'),
      ),
    ).toBe(true);

    for (const [url, sort, scope, key, query] of [
      [
        catalogUrl,
        'name',
        [null, null, null, cityId, [], [], null, null],
        'aaron',
        { cityId },
      ],
      [partners(cityId), 'cityConnection', [cityId, null, [], []], '0', {}],
    ] as const) {
      const hash = createHash('sha256')
        .update(JSON.stringify(['artists-v1', sort, scope]))
        .digest('base64url');
      const cursor = `${invalid.id}.${Buffer.from(key).toString('base64url')}.${hash}`;
      const { body } = await request(server)
        .get(url)
        .query({ ...query, cursor, includeTotal: true })
        .expect(200);
      expect(body.totalCount).toBe(4);
      expect(body.items).toHaveLength(3);
      for (const value of ['1', 'TRUE', '']) {
        await request(server)
          .get(url)
          .query({ ...query, hasContacts: value })
          .expect(400);
        await request(server)
          .get(url)
          .query({ ...query, includeTotal: value })
          .expect(400);
      }
    }
  });
});
