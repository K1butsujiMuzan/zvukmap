import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { configureHttp, httpOptions } from '../src/http.config.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

describe('OpenAPI integration contract', () => {
  let app: INestApplication<App> | undefined;
  let server: App;
  let document: OpenAPIObject;

  beforeAll(async () => {
    vi.stubEnv('DATABASE_URL', 'postgresql://test:test@127.0.0.1:1/test');
    vi.stubEnv('BETTER_AUTH_URL', 'https://api.example.test');
    vi.stubEnv(
      'BETTER_AUTH_SECRET',
      'openapi-test-only-secret-0123456789-abcdefghijkl',
    );
    vi.stubEnv('SWAGGER_ENABLED', 'true');
    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({})
      .compile();
    app = fixture.createNestApplication<INestApplication<App>>(httpOptions);
    configureHttp(app);
    await app.init();
    server = app.getHttpServer();
    const response = await request(server).get('/api/docs-json').expect(200);
    document = response.body as OpenAPIObject;
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('documents protected and optional cookie flows and the anonymous session response', async () => {
    expect(document.paths['/api'].get?.security).toEqual([{ session: [] }]);
    expect(document.components?.securitySchemes?.session).toMatchObject({
      in: 'cookie',
      name: '__Secure-better-auth.session_token',
    });
    expect(document.paths['/api/auth/get-session'].get?.security).toEqual([
      {},
      { session: [] },
    ]);
    expect(
      document.paths['/api/auth/two-factor/verify-totp'].post?.security,
    ).toEqual([{ session: [] }, { twoFactor: [] }]);
    await request(server).get('/api').expect(401);
    const response = await request(server)
      .get('/api/auth/get-session')
      .expect(200);
    expect(response.body).toBeNull();
  });

  it('keeps array serialization and optional fields for analytics and catalog filters', () => {
    const compare = document.paths['/api/analytics/compare'].get;
    expect(compare?.parameters).toContainEqual(
      expect.objectContaining({
        name: 'ids',
        required: true,
        style: 'form',
        explode: true,
        schema: expect.objectContaining({
          type: 'array',
          minItems: 2,
          maxItems: 5,
          uniqueItems: true,
        }),
      }),
    );
    for (const [path, name] of [
      ['/api/artists', 'CatalogResponse'],
      ['/api/tours/cities/{id}/partners', 'TourPartnersResponse'],
    ]) {
      const operation = document.paths[path].get;
      expect(operation?.security).toBeUndefined();
      expect(operation?.parameters).toContainEqual(
        expect.objectContaining({
          name: 'hasContacts',
          required: false,
          schema: expect.objectContaining({ type: 'boolean' }),
        }),
      );
      expect(document.components?.schemas?.[name]).toMatchObject({
        properties: { totalCount: { type: 'integer', minimum: 0 } },
        required: ['items', 'nextCursor'],
      });
    }
  });

  it('allows literal null for linked response objects and describes validation errors', async () => {
    const schemas = document.components?.schemas;
    for (const [name, property, model] of [
      ['CatalogListArtist', 'imageAttribution', 'ImageAttribution'],
      ['ArtistImage', 'attribution', 'ImageAttribution'],
      ['OverviewResponse', 'genres', 'AnalyticsGenres'],
    ]) {
      expect(schemas?.[name]).toMatchObject({
        properties: {
          [property]: {
            oneOf: [
              { $ref: `#/components/schemas/${model}` },
              { type: 'object', nullable: true, enum: [null] },
            ],
          },
        },
      });
    }
    const compare = document.paths['/api/analytics/compare'].get;
    expect(compare?.responses[400]).toMatchObject({
      content: {
        'application/json': { schema: { required: ['statusCode', 'message'] } },
      },
    });
    const response = await request(server)
      .get('/api/analytics/compare?kind=country&ids=RUS')
      .expect(400);
    expect(response.body).toMatchObject({
      statusCode: 400,
      message: expect.any(Array),
    });
  });
});
