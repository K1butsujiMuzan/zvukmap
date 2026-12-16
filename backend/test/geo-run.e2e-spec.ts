import { randomBytes, randomUUID } from 'node:crypto';
import { writeFile, readFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { configureHttp, httpOptions } from '../src/http.config.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';
import { withWriter } from '../src/importer/session.js';
import { Matcher } from '../src/importer/musicbrainz/matcher.js';
import { executeGeo, report } from '../src/importer/musicbrainz/geo-run.js';
import { digest } from '../src/importer/geography/reference.js';
import { parseArea } from '../src/importer/musicbrainz/areas.js';

beforeAll(() => deployTestMigrations(), 30000);
it('atomically refines only verified evidence, resumes and exposes the result over HTTP', async () => {
  const url = getTestDatabaseUrl();
  const db = new PrismaClient({ adapter: new PrismaPg(url) });
  const file = join(tmpdir(), randomUUID());
  const sourceCode = 'musicbrainz';
  const observedAt = new Date('2026-12-12T00:00:00Z');
  const fact = { sourceCode, observedAt };
  let app: INestApplication<App> | undefined;
  try {
    await db.dataSource.upsert({
      where: { code: sourceCode },
      create: { code: sourceCode, name: 'MusicBrainz' },
      update: {},
    });
    const area = (kind: string, countryId?: number, regionId?: number) =>
      db.geoArea.create({
        data: {
          ...fact,
          kind,
          name: kind,
          mapId: randomUUID(),
          countryId,
          regionId,
        },
      });
    const country = await area('COUNTRY');
    const region = await area('REGION', country.id);
    const city = await area('CITY', country.id, region.id);
    const other = await area('CITY', country.id, region.id);
    const places = [{ ...country, isoAlpha2: 'RU' }, region, city, other];
    const cityId = randomUUID(),
      regionId = randomUUID(),
      ambiguous = randomUUID();
    const nodes = [
      parseArea({ id: cityId, type: 'City', name: 'City' }),
      parseArea({ id: regionId, type: 'Subdivision', name: 'Region' }),
      parseArea({
        id: ambiguous,
        type: 'City',
        name: 'CITY',
        'iso-3166-1-codes': ['RU'],
      }),
    ];
    const matcher = new Matcher(
      new Map(nodes.map((n) => [n.id, n])),
      places,
      [],
      [city, region].map((p, i) => ({
        areaId: p.id,
        sourceCode,
        namespace: 'area_mbid',
        externalId: nodes[i].id,
      })),
    );
    const ids: number[] = [],
      rows: string[] = [];
    for (const [i, old] of [
      null,
      country,
      region,
      country,
      city,
      country,
      other,
      null,
    ].entries()) {
      const mbid = randomUUID();
      const artist = await db.artist.create({
        data: {
          ...fact,
          name: 'Original',
          nameKey: 'original',
          kind: 'PERSON',
          externalIds: {
            create: {
              ...fact,
              namespace: 'artist_mbid',
              externalId: mbid,
              method: 'NATIVE_ID',
              confirmedAt: observedAt,
              evidenceRef: 'fixture',
            },
          },
        },
      });
      ids.push(artist.id);
      if (old)
        await db.artistGeo.create({
          data: {
            ...fact,
            artistId: artist.id,
            areaId: old.id,
            kind: 'BIRTH',
            evidenceKey: 'begin-area',
            evidenceRef: 'old',
            observedAt: i === 5 ? new Date('2027-01-01') : observedAt,
          },
        });
      rows.push(
        JSON.stringify({
          id: mbid,
          name: 'Do not overwrite',
          type: 'Person',
          'begin-area': {
            id: i === 7 ? ambiguous : i === 3 || i === 4 ? regionId : cityId,
          },
        }),
      );
    }
    const content = [...rows, rows[0]].join('\n');
    await writeFile(file, content);
    const config = {
      file,
      area: 'fixture',
      manifest: 'fixture',
      batch: 2,
      limit: null,
    };
    const init = async () => ({
      params: {
        ...config,
        observed: observedAt.toISOString(),
        sha: digest(await readFile(file)),
        areaHash: digest('area'),
        manifestHash: digest('manifest'),
        decisions: digest('fixture'),
      },
      ctx: {
        matcher,
        verified: new Set([cityId, regionId]),
        observedAt,
        manifestHash: digest('manifest'),
      },
      check: () => Promise.resolve(),
      timing: {},
    });
    const links = () =>
      db.artistGeo.findMany({
        where: { artistId: { in: ids } },
        orderBy: { artistId: 'asc' },
      });
    const artists = () =>
      db.artist.findMany({
        where: { id: { in: ids } },
        orderBy: { id: 'asc' },
        include: { aliases: true, genres: true, externalIds: true },
      });
    const original = await artists(),
      before = await links(),
      runs = await db.importRun.count();
    const cancel = new AbortController(),
      signal = new AbortController().signal;
    let id = 0;
    const run = (
      input: typeof config | number,
      dry = false,
      pause = false,
      fail = false,
    ) =>
      withWriter(url, (write) =>
        executeGeo(
          (fn) =>
            write(async (tx) => {
              const result = await fn(tx);
              if (
                fail &&
                id &&
                (await tx.artistGeo.count({ where: { artistId: ids[0] } }))
              )
                throw Error('ROLLBACK_TEST');
              return result;
            }),
          input,
          dry,
          pause ? cancel.signal : signal,
          {
            started: (value) => {
              id = value;
            },
            commit: () => {
              if (pause) cancel.abort();
            },
          },
          init,
        ),
      );
    const dry = await run(config, true);
    expect(dry.counters).toMatchObject({
      world_inserted: 1,
      world_COUNTRY_to_CITY: 1,
      world_REGION_to_CITY: 1,
      world_COUNTRY_to_REGION: 1,
      world_morePrecise: 1,
      world_newer: 1,
      conflicts: 1,
      ambiguous: 1,
      duplicates: 1,
    });
    expect(await db.importRun.count()).toBe(runs);
    expect(await links()).toEqual(before);
    await expect(run(config, false, false, true)).rejects.toThrow(
      'ROLLBACK_TEST',
    );
    expect((await report(url, id)).counters.processed).toBe(0);
    expect(await links()).toEqual(before);
    await expect(run(id, false, true)).rejects.toThrow();
    expect(await report(url, id)).toMatchObject({
      state: 'PAUSED',
      counters: { processed: 2 },
    });
    await writeFile(file, content + '\n{}');
    await expect(run(id)).rejects.toThrow('INPUT_CHANGED');
    await writeFile(file, content);
    const resumed = await run(id);
    expect(resumed.counters).toMatchObject({
      processed: 9,
      matchedArtists: 8,
      world_uniqueArtists: 7,
      world_uniqueCITY: 1,
      world_uniqueREGION: 1,
    });
    const after = await links();
    expect(after.map((x) => x.areaId)).toEqual([
      city.id,
      city.id,
      city.id,
      region.id,
      city.id,
      country.id,
      other.id,
    ]);
    expect(JSON.parse(after[1].evidenceRef)).toMatchObject({
      origin: cityId,
      previous: { ref: 'old' },
    });
    expect((await run(config)).counters.world_unchanged).toBe(4);
    expect(await links()).toEqual(after);
    expect(await artists()).toEqual(original);
    vi.stubEnv('DATABASE_URL', url);
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('BETTER_AUTH_URL', 'http://127.0.0.1:5000');
    vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
    const { AppModule } = await import('../src/app.module.js');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    app = module.createNestApplication<INestApplication<App>>(httpOptions);
    configureHttp(app);
    await app.init();
    const http = request(app.getHttpServer());
    const map = await http
      .get('/api/map/artist-counts')
      .query({ kind: 'city', parentKind: 'country', parentId: country.mapId })
      .expect(200);
    expect(map.body.items).toContainEqual({
      kind: 'city',
      id: city.mapId,
      count: 4,
    });
    const catalog = await http
      .get('/api/artists')
      .query({ cityId: city.mapId })
      .expect(200);
    expect(catalog.body.items).toHaveLength(4);
    const passport = await http
      .get('/api/geography/areas/city/' + city.mapId + '/passport')
      .expect(200);
    expect(passport.body.artistCount).toBe(4);
  } finally {
    await app?.close();
    vi.unstubAllEnvs();
    await db.$disconnect();
    await unlink(file).catch(() => undefined);
  }
}, 30000);
