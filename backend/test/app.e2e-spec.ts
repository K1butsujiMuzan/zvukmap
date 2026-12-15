import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { configureHttp, httpOptions } from '../src/http.config.js';

const frontendOrigin = 'http://127.0.0.1:3000';
const apiOrigin = 'http://127.0.0.1:5000';

function getTestDatabaseUrl(): string {
  const testUrl = URL.parse(process.env.E2E_DATABASE_URL ?? '');
  const devUrl = URL.parse(process.env.DATABASE_URL ?? '');
  if (
    !testUrl ||
    !['postgresql:', 'postgres:'].includes(testUrl.protocol) ||
    !['127.0.0.1', 'localhost'].includes(testUrl.hostname) ||
    testUrl.pathname !== '/music_map_e2e' ||
    testUrl.search ||
    testUrl.hash ||
    devUrl?.pathname === testUrl.pathname
  ) {
    throw new Error(
      'E2E_DATABASE_URL must point to a separate local music_map_e2e database. See README.md.',
    );
  }
  return testUrl.href;
}

describe('HTTP and authentication (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let server: App;

  beforeAll(async () => {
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

    execFileSync(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      {
        timeout: 20_000,
        stdio: 'inherit',
      },
    );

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
