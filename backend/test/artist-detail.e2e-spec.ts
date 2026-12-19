import { runPhotos } from '../src/importer/photos/import.js';
import { randomBytes, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { configureHttp, httpOptions } from '../src/http.config.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

async function seed(db: PrismaService) {
  const sourceCode = `detail-${randomUUID()}`;
  const secondSource = `${sourceCode}-alt`;
  const observedAt = new Date('2026-12-15T12:00:00Z');
  const fact = { sourceCode, observedAt };
  await db.dataSource.createMany({
    data: [
      { code: sourceCode, name: 'Detail E2E' },
      { code: secondSource, name: 'Other source' },
    ],
  });
  const artist = await db.artist.create({
    data: {
      ...fact,
      name: 'Main artist',
      nameKey: 'main artist',
      kind: 'PERSON',
      birthYear: 1960,
      deathYear: 2020,
      activeFromYear: 1980,
    },
  });
  const artistId = artist.id;
  const group = await db.artist.create({
    data: {
      ...fact,
      name: 'Band',
      nameKey: 'band',
      kind: 'GROUP',
      activeFromYear: 2001,
    },
  });
  const other = await db.artist.create({
    data: { ...fact, name: 'Other artist', nameKey: 'other artist' },
  });
  await db.artistMember.createMany({
    data: [
      { ...fact, groupId: group.id, memberId: artistId },
      {
        ...fact,
        sourceCode: secondSource,
        groupId: group.id,
        memberId: artistId,
      },
    ],
  });
  await db.artistAlias.createMany({
    data: [sourceCode, secondSource].map((sourceCode) => ({
      sourceCode,
      observedAt,
      artistId,
      alias: 'Pseudonym',
      nameKey: 'pseudonym',
      locale: 'en',
    })),
  });
  const area = await db.geoArea.create({
    data: {
      ...fact,
      kind: 'COUNTRY',
      name: 'Test territory',
      mapId: sourceCode,
    },
  });
  await db.artistGeo.createMany({
    data: ['BIRTH', 'DEATH'].map((kind) => ({
      ...fact,
      artistId,
      areaId: area.id,
      kind,
      evidenceKey: kind,
      evidenceRef: 'fixture',
    })),
  });
  const genre = await db.genre.create({
    data: { ...fact, code: sourceCode, name: 'Test genre' },
  });
  await db.genreTerm.create({
    data: { ...fact, genreId: genre.id, termKey: 'test', label: genre.name },
  });
  await db.artistGenre.create({ data: { ...fact, artistId, termKey: 'test' } });
  await db.artistPopularity.create({
    data: {
      ...fact,
      artistId,
      platform: 'test',
      metricCode: 'plays',
      value: '999999999999999999.123456',
    },
  });
  await db.artistResource.createMany({
    data: [
      { kind: 'IMAGE', uri: 'https://example.org/photo', rightsRef: 'license' },
      {
        kind: 'IMAGE',
        uri: 'https://user:pass@example.org/photo',
        rightsRef: 'license',
      },
      { kind: 'CONTACT', uri: 'mailto:booking@example.org' },
      { kind: 'OFFICIAL_SITE', uri: 'https://example.org/' },
      { kind: 'SOCIAL', uri: 'https://example.org/social' },
      { kind: 'MUSIC_LINK', uri: 'https://example.org/music' },
    ].map((resource) => ({ ...fact, artistId, ...resource })),
  });
  const solo = await db.releaseGroup.create({
    data: { ...fact, title: 'Unissued', kind: 'ALBUM', firstReleaseYear: 2005 },
  });
  const album = await db.releaseGroup.create({
    data: { ...fact, title: 'Album', kind: 'ALBUM' },
  });
  const compilation = await db.releaseGroup.create({
    data: { ...fact, title: 'Sampler' },
  });
  const coverId = randomUUID();
  await db.albumCover.create({
    data: {
      groupId: album.id,
      groupMbid: randomUUID(),
      releaseMbid: coverId,
      source: 'cover_art_archive',
      snapshotAt: new Date(),
    },
  });
  await db.releaseGroupArtist.createMany({
    data: [
      { ...fact, artistId, releaseGroupId: solo.id },
      { ...fact, artistId, releaseGroupId: album.id },
      { ...fact, sourceCode: secondSource, artistId, releaseGroupId: album.id },
    ],
  });
  const edition = await db.release.create({
    data: { ...fact, groupId: album.id, title: 'Edition', releaseYear: 2000 },
  });
  const sampler = await db.release.create({
    data: { ...fact, groupId: compilation.id, title: 'Sampler' },
  });
  const independent = await db.release.create({
    data: { ...fact, title: 'Independent' },
  });
  const unrelated = await db.release.create({
    data: { ...fact, title: 'Unrelated' },
  });
  await db.releaseArtist.createMany({
    data: [
      { ...fact, artistId, releaseId: edition.id },
      { ...fact, sourceCode: secondSource, artistId, releaseId: edition.id },
      { ...fact, artistId, releaseId: independent.id },
    ],
  });
  const song = await db.recording.create({
    data: { ...fact, title: 'Song', durationMs: 180_000 },
  });
  const extraSong = await db.recording.create({
    data: { ...fact, title: 'Extra song' },
  });
  const guestSong = await db.recording.create({
    data: { ...fact, title: 'Guest song' },
  });
  await db.recordingArtist.createMany({
    data: [
      { ...fact, artistId, recordingId: song.id },
      { ...fact, sourceCode: secondSource, artistId, recordingId: song.id },
      { ...fact, artistId, recordingId: extraSong.id },
    ],
  });
  await db.releaseTrack.createMany({
    data: [
      {
        releaseId: edition.id,
        mediumPosition: 1,
        trackPosition: 0,
        recordingId: song.id,
        displayNumber: 'A0',
      },
      {
        releaseId: edition.id,
        mediumPosition: 1,
        trackPosition: 1,
        recordingId: guestSong.id,
      },
      {
        releaseId: edition.id,
        mediumPosition: 2,
        trackPosition: 0,
        recordingId: song.id,
      },
      {
        releaseId: sampler.id,
        mediumPosition: 1,
        trackPosition: 1,
        recordingId: song.id,
      },
    ].map((track) => ({ ...fact, ...track })),
  });
  await db.recordingPlayback.createMany({
    data: [
      {
        kind: 'PREVIEW',
        platform: 'apple-music',
        uri: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview115/v4/e5/74/ea/e574ea35-5d6d-56d0-73b0-abe24a2fcf00/mzaf_16881033463858329452.plus.aac.p.m4a',
        rightsRef: 'preview-rights',
      },
      {
        kind: 'EMBED',
        platform: 'yandex-music',
        uri: 'https://music.yandex.ru/iframe/album/7/track/42',
        rightsRef: 'embed-rights',
      },
      {
        kind: 'EXTERNAL_LINK',
        uri: 'https://www.youtube.com/watch?v=aaaaaaaaaaa',
      },
      {
        kind: 'EXTERNAL_LINK',
        uri: 'https://www.youtube.com/watch?v=bbbbbbbbbbb',
        expiresAt: new Date('2000-01-01T00:00:00Z'),
      },
      { kind: 'EXTERNAL_LINK', uri: 'https://user:pass@example.org/song' },
    ].map((option) => ({
      ...fact,
      recordingId: song.id,
      platform: 'youtube',
      ...option,
    })),
  });
  await db.recordingExternalId.createMany({
    data: [
      { namespace: 'youtube_video_id', externalId: 'aaaaaaaaaaa' },
      { namespace: 'youtube_video_id', externalId: 'bbbbbbbbbbb' },
      { namespace: 'yandex_track_id', externalId: '42' },
      {
        namespace: 'apple_preview_url',
        externalId:
          'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview115/v4/e5/74/ea/e574ea35-5d6d-56d0-73b0-abe24a2fcf00/mzaf_16881033463858329452.plus.aac.p.m4a',
      },
    ].map((identifier) => ({
      ...identifier,
      ...fact,
      recordingId: song.id,
      method: 'REVIEWED',
      evidenceRef: 'fixture',
      confirmedAt: observedAt,
    })),
  });
  return {
    artist,
    group,
    other,
    sourceCode,
    solo,
    album,
    compilation,
    coverId,
    edition,
    sampler,
    independent,
    unrelated,
    song,
    extraSong,
    guestSong,
  };
}

describe('Public artist details (e2e)', () => {
  let app: INestApplication<App> | undefined;
  let server: App;
  let data: Awaited<ReturnType<typeof seed>>;
  const url = (suffix = '') => `/api/artists/${data.artist.id}${suffix}`;

  beforeAll(async () => {
    deployTestMigrations();
    vi.stubEnv('DATABASE_URL', getTestDatabaseUrl());
    vi.stubEnv('NODE_ENV', 'test');
    vi.stubEnv('BETTER_AUTH_URL', 'http://127.0.0.1:5000');
    vi.stubEnv('BETTER_AUTH_SECRET', randomBytes(32).toString('hex'));
    vi.stubEnv('SWAGGER_ENABLED', 'true');
    const { AppModule } = await import('../src/app.module.js');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<INestApplication<App>>(httpOptions);
    configureHttp(app);
    await app.init();
    server = app.getHttpServer();
    data = await seed(app.get(PrismaService));
  }, 30_000);

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('imports photos once and serves attribution for the selected image only', async () => {
    const db = app!.get(PrismaService);
    const name = 'photo' + randomUUID().replaceAll('-', '');
    const observedAt = new Date();
    const a = await db.artist.create({
      data: { name, nameKey: name, sourceCode: data.sourceCode, observedAt },
    });
    const mbid = randomUUID(),
      qid = 'Q9' + a.id;
    await db.dataSource.createMany({
      data: [{ code: 'musicbrainz', name: 'MusicBrainz' }],
      skipDuplicates: true,
    });
    await db.artistExternalId.create({
      data: {
        artistId: a.id,
        sourceCode: 'musicbrainz',
        namespace: 'artist_mbid',
        externalId: mbid,
        method: 'NATIVE_ID',
        observedAt,
        confirmedAt: observedAt,
        evidenceRef: 'fixture',
      },
    });
    const image = {
      author: 'A',
      licenseName: 'CC BY 4.0',
      filePageUrl: 'https://commons.wikimedia.org/wiki/File:A.jpg',
      attributionText: 'A · CC BY 4.0',
    };
    const uri = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/A.jpg';
    const rightsRef = 'https://creativecommons.org/licenses/by/4.0/';
    const api = {
      requests: { commons: 0, sparql: 0, retries: 0 },
      lookup: async () => [{ mbid, qid }],
      entities: async () =>
        new Map([
          [
            qid,
            { mbids: [mbid], images: [{ name: 'A.jpg', preferred: false }] },
          ],
        ]),
      photos: async () =>
        new Map([
          [
            'A.jpg',
            { pixels: 1, data: { ...image, uri, rightsRef, label: 'A.jpg' } },
          ],
        ]),
    };
    const run = (apply: boolean, provider = api) =>
      runPhotos(
        process.env.DATABASE_URL!,
        { scan: 0, limit: 1, countries: [], after: a.id - 1, apply },
        provider,
      );
    const where = { artistId: a.id };
    expect(
      await run(true, {
        ...api,
        entities: async () =>
          new Map([[qid, { mbids: [mbid, randomUUID()], images: [] }]]),
      }),
    ).toMatchObject({ images: 0, newQids: 0, skips: { p434_conflict: 1 } });
    expect(await run(false)).toMatchObject({
      images: 1,
      newQids: 1,
      errors: [],
    });
    expect(await db.artistResource.count({ where })).toBe(0);
    expect(await db.artistExternalId.count({ where })).toBe(1);
    expect(await run(true)).toMatchObject({
      images: 1,
      newQids: 1,
      errors: [],
    });
    expect(await run(true)).toMatchObject({ images: 0, newQids: 0 });
    expect(await db.artistResource.count({ where })).toBe(1);
    expect(await db.artistExternalId.count({ where })).toBe(2);
    await db.artistResource.create({
      data: {
        ...where,
        kind: 'IMAGE',
        sourceCode: 'wikimedia_commons',
        uri: uri + 'z',
        observedAt,
        rightsRef,
        ...image,
        author: 'B',
      },
    });
    const attribution = { ...image, licenseUrl: rightsRef };
    const profile = await request(server)
      .get('/api/artists/' + a.id)
      .expect(200);
    expect(profile.body.images).toMatchObject([
      { uri, attribution },
      { uri: uri + 'z', attribution: { author: 'B' } },
    ]);
    const list = await request(server)
      .get('/api/artists')
      .query({ q: name })
      .expect(200);
    expect(list.body.items).toMatchObject([
      { imageUrl: uri, imageAttribution: attribution },
    ]);
  }, 30000);

  it('returns a complete card and keeps life and active years separate', async () => {
    const { body } = await request(server).get(url()).expect(200);
    expect(body).toMatchObject({
      id: String(data.artist.id),
      kind: 'PERSON',
      name: 'Main artist',
      aliases: [{ name: 'Pseudonym', locale: 'en' }],
      birthYear: 1960,
      deathYear: 2020,
      activeFromYear: 1980,
      activeToYear: null,
      images: [
        {
          uri: 'https://example.org/photo',
          rightsRef: 'license',
          sourceCode: data.sourceCode,
        },
      ],
      genres: [{ id: data.sourceCode, name: 'Test genre' }],
      geography: ['BIRTH', 'DEATH'].map((type) => ({
        type,
        area: {
          id: data.sourceCode,
          kind: 'country',
          countryCode: data.sourceCode,
        },
      })),
      members: [],
      groups: [{ id: String(data.group.id), kind: 'GROUP', name: 'Band' }],
      links: [
        { kind: 'CONTACT', uri: 'mailto:booking@example.org' },
        { kind: 'MUSIC_LINK' },
        { kind: 'OFFICIAL_SITE' },
        { kind: 'SOCIAL' },
      ],
      popularity: [
        {
          sourceCode: data.sourceCode,
          platform: 'test',
          metricCode: 'plays',
          value: '999999999999999999.123456',
          measuredAt: null,
          observedAt: '2026-12-15T12:00:00.000Z',
        },
      ],
    });
    expect(body).not.toHaveProperty('releases');
    const { body: band } = await request(server)
      .get(`/api/artists/${data.group.id}`)
      .expect(200);
    expect(band.members).toEqual([
      { id: String(data.artist.id), name: 'Main artist', kind: 'PERSON' },
    ]);
    expect(band).toMatchObject({
      birthYear: null,
      deathYear: null,
      activeFromYear: 2001,
    });
  });

  it('returns an incomplete artist and empty collections and distinguishes invalid IDs', async () => {
    const incomplete = `/api/artists/${data.other.id}`;
    const { body } = await request(server).get(incomplete).expect(200);
    expect(body).toMatchObject({
      kind: null,
      birthYear: null,
      deathYear: null,
      activeFromYear: null,
      activeToYear: null,
      aliases: [],
      images: [],
      genres: [],
      geography: [],
      members: [],
      groups: [],
      links: [],
      popularity: [],
    });
    for (const suffix of ['/release-groups', '/recordings', '/releases']) {
      await request(server)
        .get(incomplete + suffix)
        .expect(200, { items: [], nextCursor: null });
      await request(server)
        .get('/api/artists/2147483647' + suffix)
        .expect(404);
    }
    await request(server).get('/api/artists/2147483648').expect(400);
    await request(server).get('/api/artists/2147483647').expect(404);
    await request(server)
      .get(url('/recordings'))
      .query({ limit: 101 })
      .expect(400);
    await request(server)
      .get(url('/releases'))
      .query({ releaseGroupId: '0001' })
      .expect(400);
  });

  it('paginates unique groups and exposes direct credit without a release', async () => {
    const route = url('/release-groups');
    const { body: first } = await request(server)
      .get(route)
      .query({ limit: 1 })
      .expect(200);
    expect(first.items).toEqual([
      {
        id: String(data.solo.id),
        title: 'Unissued',
        cover: null,
        firstReleaseYear: 2005,
        kind: 'ALBUM',
        associationTypes: ['RELEASE_GROUP_CREDIT'],
      },
    ]);
    const { body: next } = await request(server)
      .get(route)
      .query({ limit: 2, cursor: first.nextCursor })
      .expect(200);
    expect(next.nextCursor).toBeNull();
    expect(next.items).toEqual([
      {
        id: String(data.album.id),
        title: 'Album',
        cover: {
          imageUrl: `https://coverartarchive.org/release/${data.coverId}/front-500`,
          source: 'cover_art_archive',
          releaseMbid: data.coverId,
          sourceUrl: `https://musicbrainz.org/release/${data.coverId}/cover-art`,
        },
        firstReleaseYear: null,
        kind: 'ALBUM',
        associationTypes: [
          'RECORDING_CREDIT',
          'RELEASE_CREDIT',
          'RELEASE_GROUP_CREDIT',
        ],
      },
      {
        id: String(data.compilation.id),
        cover: null,
        title: 'Sampler',
        firstReleaseYear: null,
        kind: null,
        associationTypes: ['RECORDING_CREDIT'],
      },
    ]);
    await request(server)
      .get(url('/releases'))
      .query({ cursor: first.nextCursor })
      .expect(400);
    await request(server)
      .get(`/api/artists/${data.other.id}/release-groups`)
      .query({ cursor: first.nextCursor })
      .expect(400);
  });

  it('keeps edition and recording credits separate and scopes release cursors', async () => {
    const route = url('/releases');
    const { body: first } = await request(server)
      .get(route)
      .query({ limit: 1 })
      .expect(200);
    expect(first.items).toEqual([
      {
        id: String(data.edition.id),
        title: 'Edition',
        releaseGroupId: String(data.album.id),
        releaseYear: 2000,
        associationTypes: [
          'RECORDING_CREDIT',
          'RELEASE_CREDIT',
          'RELEASE_GROUP_CREDIT',
        ],
      },
    ]);
    const { body: next } = await request(server)
      .get(route)
      .query({ cursor: first.nextCursor })
      .expect(200);
    expect(next.nextCursor).toBeNull();
    expect(next.items).toMatchObject([
      {
        id: String(data.sampler.id),
        releaseGroupId: String(data.compilation.id),
        associationTypes: ['RECORDING_CREDIT'],
      },
      {
        id: String(data.independent.id),
        releaseGroupId: null,
        associationTypes: ['RELEASE_CREDIT'],
      },
    ]);
    await request(server)
      .get(route)
      .query({ releaseGroupId: data.album.id, cursor: first.nextCursor })
      .expect(400);
    await request(server)
      .get(route)
      .query({ releaseGroupId: data.album.id })
      .expect(200, { items: first.items, nextCursor: null });
    await request(server)
      .get(route)
      .query({ releaseGroupId: data.solo.id })
      .expect(200, { items: [], nextCursor: null });
  });

  it('returns only credited recordings with eligible options and pages tracks by disc and position', async () => {
    const { body: songs } = await request(server)
      .get(url('/recordings'))
      .query({ limit: 1 })
      .expect(200);
    expect(songs.items).toMatchObject([
      {
        id: String(data.song.id),
        durationMs: 180_000,
        playback: [
          { kind: 'PREVIEW', platform: 'apple-music' },
          { kind: 'EMBED', platform: 'yandex-music' },
          { kind: 'EXTERNAL_LINK', platform: 'youtube' },
        ],
      },
    ]);
    const { body: nextSong } = await request(server)
      .get(url('/recordings'))
      .query({ cursor: songs.nextCursor })
      .expect(200);
    expect(nextSong).toEqual({
      items: [
        {
          id: String(data.extraSong.id),
          title: 'Extra song',
          durationMs: null,
          playback: [],
        },
      ],
      nextCursor: null,
    });
    const route = url(`/releases/${data.edition.id}/tracks`);
    const { body: first } = await request(server)
      .get(route)
      .query({ limit: 1 })
      .expect(200);
    expect(first.items).toMatchObject([
      {
        mediumPosition: 1,
        trackPosition: 0,
        displayNumber: 'A0',
        title: null,
        recording: songs.items[0],
      },
    ]);
    const { body: next } = await request(server)
      .get(route)
      .query({ limit: 2, cursor: first.nextCursor })
      .expect(200);
    expect(next.nextCursor).toBeNull();
    expect(next.items).toMatchObject([
      {
        mediumPosition: 1,
        trackPosition: 1,
        recording: { id: String(data.guestSong.id), playback: [] },
      },
      { mediumPosition: 2, trackPosition: 0, recording: songs.items[0] },
    ]);
    await request(server)
      .get(url(`/releases/${data.sampler.id}/tracks`))
      .query({ cursor: first.nextCursor })
      .expect(400);
    await request(server)
      .get(route)
      .query({ cursor: songs.nextCursor })
      .expect(400);
    await request(server)
      .get(url(`/releases/${data.independent.id}/tracks`))
      .expect(200, { items: [], nextCursor: null });
    await request(server)
      .get(url(`/releases/${data.unrelated.id}/tracks`))
      .expect(404);
  });

  it('documents all five routes and their response DTOs in Swagger', async () => {
    const { body } = await request(server).get('/api/docs-json').expect(200);
    const routes = {
      '': 'ArtistDetail',
      '/release-groups': 'ArtistReleaseGroupsPage',
      '/releases': 'ArtistReleasesPage',
      '/recordings': 'ArtistRecordingsPage',
      '/releases/{releaseId}/tracks': 'ArtistReleaseTracksPage',
    };
    for (const [suffix, schema] of Object.entries(routes)) {
      const operation = body.paths[`/api/artists/{artistId}${suffix}`].get;
      expect(
        operation.responses['200'].content['application/json'].schema.$ref,
      ).toBe(`#/components/schemas/${schema}`);
      expect(operation.responses).toHaveProperty('400');
      expect(operation.responses).toHaveProperty('404');
      expect(operation.security ?? []).toEqual([]);
    }
  });
});
