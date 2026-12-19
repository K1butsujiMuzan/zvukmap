import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractPlayback } from '../src/importer/musicbrainz/playback-extract.js';
import { PlaybackCatalog } from '../src/importer/musicbrainz/playback-catalog.js';
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { configureHttp, httpOptions } from '../src/http.config.js';
import {
  playbackManifestSchema,
  processPlaybackManifest,
} from '../src/importer/playback-manifest.js';
import { withWriter } from '../src/importer/session.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

async function seed(db: PrismaClient) {
  const sourceCode = `stream-${randomUUID()}`;
  const observedAt = new Date('2020-01-01T00:00:00Z');
  const fact = { sourceCode, observedAt };
  await db.dataSource.createMany({
    data: [
      { code: sourceCode, name: 'Streaming test' },
      { code: 'musicbrainz', name: 'MusicBrainz' },
    ],
    skipDuplicates: true,
  });
  const mapId = sourceCode;
  const country = await db.geoArea.create({
    data: { ...fact, kind: 'COUNTRY', name: 'Test country', mapId },
  });
  const region = await db.geoArea.create({
    data: {
      ...fact,
      kind: 'REGION',
      name: 'Test region',
      mapId,
      countryId: country.id,
    },
  });
  const city = await db.geoArea.create({
    data: {
      ...fact,
      kind: 'CITY',
      name: 'Test city',
      mapId,
      countryId: country.id,
      regionId: region.id,
    },
  });
  const detached = await db.geoArea.create({
    data: {
      ...fact,
      kind: 'CITY',
      name: 'Detached',
      mapId: `${mapId}-detached`,
      countryId: country.id,
    },
  });
  const empty = await db.geoArea.create({
    data: {
      ...fact,
      kind: 'CITY',
      name: 'Empty',
      mapId: `${mapId}-empty`,
      countryId: country.id,
    },
  });
  const [local, guest, detachedArtist] = await db.artist.createManyAndReturn({
    data: ['local', 'guest', 'detached'].map((name) => ({
      ...fact,
      name,
      nameKey: name,
    })),
  });
  const links = [
    { artistId: local.id, areaId: city.id, kind: 'BIRTH' },
    { artistId: local.id, areaId: region.id, kind: 'BASED_IN' },
    { artistId: guest.id, areaId: city.id, kind: 'DEATH' },
    { artistId: detachedArtist.id, areaId: detached.id, kind: 'FORMATION' },
  ];
  await db.artistGeo.createMany({
    data: links.map((link) => ({
      ...fact,
      ...link,
      evidenceKey: link.kind,
      evidenceRef: 'fixture',
    })),
  });
  const records = [];
  for (const title of [
    'External',
    'Embed',
    'Bad URL',
    'Expired',
    'No evidence',
    'Detached',
    'Guest',
    'Missing playback',
    'Manifest',
  ])
    records.push(await db.recording.create({ data: { ...fact, title } }));
  const [
    external,
    embed,
    invalid,
    expired,
    unknown,
    detachedSong,
    guestSong,
    missing,
    manifestSong,
  ] = records;
  await db.recordingArtist.createMany({
    data: [
      ...[
        external,
        embed,
        invalid,
        expired,
        unknown,
        missing,
        manifestSong,
      ].map(({ id }) => ({ artistId: local.id, recordingId: id })),
      { artistId: guest.id, recordingId: external.id },
      { artistId: guest.id, recordingId: guestSong.id },
      { artistId: detachedArtist.id, recordingId: detachedSong.id },
    ].map((credit) => ({ ...fact, ...credit })),
  });

  const options = [
    [
      external.id,
      'aaaaaaaaaaa',
      'EXTERNAL_LINK',
      'https://youtu.be/aaaaaaaaaaa',
    ],
    [
      external.id,
      'aaaaaaaaaaa',
      'EXTERNAL_LINK',
      'https://www.youtube.com/watch?v=aaaaaaaaaaa',
    ],
    [
      embed.id,
      '42',
      'EMBED',
      'https://music.yandex.ru/iframe/album/7/track/42',
    ],
    [
      embed.id,
      'bbbbbbbbbbb',
      'EXTERNAL_LINK',
      'https://www.youtube.com/watch?v=bbbbbbbbbbb',
    ],
    [
      invalid.id,
      '43',
      'EMBED',
      'https://music.yandex.ru/iframe/album/7/track/43?token=forbidden',
    ],
    [
      expired.id,
      '44',
      'EMBED',
      'https://music.yandex.ru/iframe/album/7/track/44',
    ],
    [
      unknown.id,
      'eeeeeeeeeee',
      'EXTERNAL_LINK',
      'https://www.youtube.com/watch?v=eeeeeeeeeee',
    ],
    [
      detachedSong.id,
      'fffffffffff',
      'EXTERNAL_LINK',
      'https://youtu.be/fffffffffff',
    ],
    [
      guestSong.id,
      'ggggggggggg',
      'EXTERNAL_LINK',
      'https://youtu.be/ggggggggggg',
    ],
  ] as const;
  for (const [recordingId, externalId, kind, uri] of options) {
    if (recordingId !== unknown.id) {
      await db.recordingExternalId.createMany({
        data: [
          {
            ...fact,
            recordingId,
            externalId,
            namespace:
              kind === 'EMBED' ? 'yandex_track_id' : 'youtube_video_id',
            method: 'REVIEWED',
            confirmedAt: observedAt,
            evidenceRef: 'fixture',
          },
        ],
        skipDuplicates: true,
      });
    }
    await db.recordingPlayback.create({
      data: {
        ...fact,
        recordingId,
        kind,
        uri,
        platform: kind === 'EMBED' ? 'yandex-music' : 'youtube',
        rightsRef: kind === 'EMBED' ? 'fixture permission' : null,
        expiresAt: recordingId === expired.id ? observedAt : null,
      },
    });
  }
  const recordingMbid = randomUUID();
  const artistMbid = randomUUID();
  const mb = {
    ...fact,
    sourceCode: 'musicbrainz',
    method: 'NATIVE_ID',
    confirmedAt: observedAt,
    evidenceRef: 'fixture',
  };
  await db.recordingExternalId.create({
    data: {
      ...mb,
      recordingId: manifestSong.id,
      namespace: 'recording_mbid',
      externalId: recordingMbid,
    },
  });
  await db.artistExternalId.create({
    data: {
      ...mb,
      artistId: local.id,
      namespace: 'artist_mbid',
      externalId: artistMbid,
    },
  });
  return {
    mapId,
    empty,
    local,
    guest,
    external,
    embed,
    detachedSong,
    recordingMbid,
    artistMbid,
    manifestSong,
  };
}

describe('territory recordings and local playback manifest (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let db: PrismaClient;
  let data: Awaited<ReturnType<typeof seed>>;
  let url: string;
  const statements: string[] = [];
  const route = (kind = 'country', id = data.mapId) =>
    `/api/geography/areas/${kind}/${id}/recordings`;
  const server = () => app!.getHttpServer();

  beforeAll(async () => {
    deployTestMigrations();
    url = getTestDatabaseUrl();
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
    data = await seed(db);
  }, 30_000);

  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
    vi.unstubAllEnvs();
  });

  it('uses the public map hierarchy and direct credits, with the same playback as artist recordings', async () => {
    const expected = [data.external, data.embed].map(({ id }) => String(id));
    for (const kind of ['city', 'region', 'country']) {
      const { body } = await request(server()).get(route(kind)).expect(200);
      expect(body.area).toMatchObject({ kind, id: data.mapId });
      expect(body.items.map(({ id }: { id: string }) => id)).toEqual(
        kind === 'country'
          ? [...expected, String(data.detachedSong.id)]
          : expected,
      );
      expect(body.items[0].artists).toEqual([
        { id: String(data.local.id), name: 'local', matchesArea: true },
        { id: String(data.guest.id), name: 'guest', matchesArea: false },
      ]);
      expect(body.items[0].playback).toHaveLength(1);
    }
    const territory = (await request(server()).get(route('city')).expect(200))
      .body;
    const artist = (
      await request(server())
        .get(`/api/artists/${data.local.id}/recordings`)
        .expect(200)
    ).body;
    expect(territory.items[0].playback).toEqual(artist.items[0].playback);
    expect(territory.items[1].playback).toEqual(artist.items[1].playback);
    await request(server())
      .get(route('city', data.empty.mapId))
      .expect(200)
      .expect(({ body }) =>
        expect(body).toMatchObject({ items: [], nextCursor: null }),
      );
  });

  it('filters IN_APP, keeps the external fallback and scopes the cursor', async () => {
    const { body: first } = await request(server())
      .get(route())
      .query({ limit: 1 })
      .expect(200);
    expect(first.items).toHaveLength(1);
    expect(first.nextCursor).toEqual(expect.any(String));
    await request(server())
      .get(route())
      .query({ cursor: first.nextCursor, limit: 50 })
      .expect(200)
      .expect(({ body }) =>
        expect(body.items).toMatchObject([
          { id: String(data.embed.id) },
          { id: String(data.detachedSong.id) },
        ]),
      );
    await request(server())
      .get(route('region'))
      .query({ cursor: first.nextCursor })
      .expect(400);
    await request(server())
      .get(route())
      .query({ cursor: first.nextCursor, playback: 'IN_APP' })
      .expect(400);
    const { body } = await request(server())
      .get(route())
      .query({ playback: 'IN_APP' })
      .expect(200);
    expect(body.items).toMatchObject([
      {
        id: String(data.embed.id),
        playback: [{ kind: 'EMBED' }, { kind: 'EXTERNAL_LINK' }],
      },
    ]);
    expect(body.items).toHaveLength(1);
    await request(server()).get(route('bogus')).expect(400);
    await request(server()).get(route('city', 'UNKNOWN')).expect(404);
    for (const query of [
      { limit: 0 },
      { limit: 51 },
      { cursor: 'bad' },
      { playback: 'in_app' },
    ])
      await request(server()).get(route()).query(query).expect(400);
  });

  it('uses a fixed number of batched reads for normal pages and publishes Swagger', async () => {
    for (const limit of [1, 50]) {
      statements.length = 0;
      await request(server()).get(route()).query({ limit }).expect(200);
      expect(
        statements.filter((sql) => /^\s*(SELECT|WITH)\b/iu.test(sql)),
      ).toHaveLength(7);
    }
    await request(server())
      .get('/api/docs-json')
      .expect(200)
      .expect(({ body }) => {
        const operation =
          body.paths['/api/geography/areas/{kind}/{id}/recordings'].get;
        expect(
          operation.responses['200'].content['application/json'].schema.$ref,
        ).toContain('TerritoryRecordingsResponse');
        expect(
          operation.parameters.map(({ name }: { name: string }) => name),
        ).toEqual(
          expect.arrayContaining(['kind', 'id', 'limit', 'cursor', 'playback']),
        );
      });
  });

  it('dry-runs, reports conflicts, applies idempotently and revokes under the writer lock', async () => {
    const entry = {
      recordingMbid: data.recordingMbid,
      artistMbids: [data.artistMbid],
      platform: 'soundcloud',
      kind: 'EXTERNAL_LINK',
      uri: `https://soundcloud.com/test/${data.recordingMbid}`,
      evidence: ['https://musicbrainz.org/doc/Recording'],
      note: 'Isolated test fixture',
    };
    const manifest = playbackManifestSchema.parse({
      version: 1,
      observedAt: '2021-01-01T00:00:00Z',
      entries: [entry],
    });
    const apply = (input: typeof manifest) =>
      withWriter(url, (write) =>
        write((tx) => processPlaybackManifest(tx, input, true)),
      );
    const dryRun = (input: typeof manifest) =>
      db.$transaction((tx) => processPlaybackManifest(tx, input, false));
    await expect(dryRun(manifest)).resolves.toMatchObject({
      totals: { ready: 1 },
    });
    expect(
      await db.recordingPlayback.count({
        where: { recordingId: data.manifestSong.id },
      }),
    ).toBe(0);
    const mixed = playbackManifestSchema.parse({
      ...manifest,
      entries: [
        {
          ...entry,
          uri: 'https://soundcloud.com/test/mismatch',
          artistMbids: [randomUUID()],
        },
        {
          ...entry,
          uri: 'https://soundcloud.com/test/missing',
          recordingMbid: randomUUID(),
        },
        {
          ...entry,
          uri: 'https://music.yandex.ru/iframe/album/7/track/55',
          platform: 'yandex-music',
          kind: 'EMBED',
        },
      ],
    });
    await expect(apply(mixed)).resolves.toMatchObject({
      totals: { conflict: 1, skipped: 2, published: 0 },
    });
    await expect(apply(manifest)).resolves.toMatchObject({
      totals: { published: 1 },
    });
    await expect(apply(manifest)).resolves.toMatchObject({
      totals: { unchanged: 1 },
    });
    await request(server())
      .get(route('city'))
      .expect(200)
      .expect(({ body }) =>
        expect(body.items.at(-1)).toMatchObject({
          id: String(data.manifestSong.id),
          playback: [{ kind: 'EXTERNAL_LINK' }],
        }),
      );
    const revocation = playbackManifestSchema.parse({
      ...manifest,
      observedAt: '2021-01-02T00:00:00Z',
      entries: [{ ...entry, action: 'revoke' }],
    });
    await expect(apply(revocation)).resolves.toMatchObject({
      totals: { revoked: 1 },
    });
    await expect(apply(manifest)).resolves.toMatchObject({
      entries: [{ reason: 'STALE_OBSERVATION' }],
    });
    await request(server())
      .get(route('city'))
      .expect(200)
      .expect(({ body }) =>
        expect(body.items.map(({ id }: { id: string }) => id)).not.toContain(
          String(data.manifestSong.id),
        ),
      );
  });
  it('publishes only direct links, preserving manual decisions across all three public views', async () => {
    const root = await mkdtemp(join(tmpdir(), 'auto-mb-'));
    const path = join(root, 'recording.jsonl');
    const recordingId = data.manifestSong.id;
    const manual = 'https://soundcloud.com/manual/' + data.recordingMbid;
    const revoked = playbackManifestSchema.parse({
      version: 1,
      observedAt: '2021-01-02T00:00:00Z',
      entries: [
        {
          recordingMbid: data.recordingMbid,
          artistMbids: [data.artistMbid],
          platform: 'soundcloud',
          kind: 'EXTERNAL_LINK',
          uri: manual,
          evidence: ['https://musicbrainz.org/doc/Recording'],
          note: 'Manual revocation',
          action: 'revoke',
        },
      ],
    });
    await withWriter(url, (write) =>
      write((tx) => processPlaybackManifest(tx, revoked, true)),
    );
    const uri = 'https://soundcloud.com/auto/' + data.recordingMbid;
    const fact = { sourceCode: data.mapId, observedAt: new Date() };
    const release = await db.release.create({
      data: { ...fact, title: 'Direct' },
    });
    await db.releaseArtist.create({
      data: { ...fact, releaseId: release.id, artistId: data.local.id },
    });
    await db.releaseTrack.create({
      data: {
        ...fact,
        recordingId,
        releaseId: release.id,
        mediumPosition: 1,
        trackPosition: 1,
      },
    });
    const run = async (apply: boolean) => {
      const catalog = new PlaybackCatalog(url);
      try {
        return await extractPlayback(
          {
            inputs: [{ entity: 'recording', path }],
            timestamp: '2022-01-01T00:00:00Z',
            batch: 1,
            maxLines: 1,
            output: join(root, randomUUID()),
            automatic: { connectionString: url, apply, limit: 2 },
            signal: new AbortController().signal,
          },
          catalog,
        );
      } finally {
        await catalog.close();
      }
    };
    try {
      await writeFile(
        path,
        JSON.stringify({
          id: data.recordingMbid,
          'artist-credit': [{ artist: { id: data.artistMbid } }],
          relations: [
            manual,
            uri,
            'https://soundcloud.com/extra/' + data.recordingMbid,
          ].map((resource) => ({
            'target-type': 'url',
            direction: 'forward',
            type: 'free streaming',
            ended: false,
            end: null,
            url: { id: randomUUID(), resource },
          })),
        }) + '\n',
      );
      const existing = () =>
        db.recordingPlayback.findMany({ where: { recordingId, uri: manual } });
      const before = await existing();
      expect(before).toHaveLength(1);
      await expect(run(false)).resolves.toMatchObject({
        candidates: 3,
        automatic: { totals: { conflict: 1, ready: 1 } },
      });
      expect(
        await db.recordingPlayback.count({ where: { recordingId, uri } }),
      ).toBe(0);
      await expect(run(true)).resolves.toMatchObject({
        automatic: { totals: { published: 1, conflict: 1 } },
      });
      await expect(run(true)).resolves.toMatchObject({
        automatic: { totals: { unchanged: 1, published: 0 } },
      });
      expect(await existing()).toEqual(before);
      const artist = '/api/artists/' + data.local.id;
      for (const endpoint of [
        route('city'),
        artist + '/recordings',
        artist + '/releases/' + release.id + '/tracks',
      ]) {
        const { body } = await request(server()).get(endpoint).expect(200);
        const song = expect.objectContaining({
          id: String(recordingId),
          playback: [
            expect.objectContaining({
              uri,
              sourceCode: 'musicbrainz-playback',
              kind: 'EXTERNAL_LINK',
            }),
          ],
        });
        expect(body.items).toContainEqual(
          endpoint.endsWith('/tracks')
            ? expect.objectContaining({ recording: song })
            : song,
        );
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 30000);
});
