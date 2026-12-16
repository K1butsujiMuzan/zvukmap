import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { playbackManifestSchema } from '../playback-manifest.js';
import { extractPlayback } from './playback-extract.js';
import type { PlaybackCatalog } from './playback-catalog.js';

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const local = uuid(1);
const guest = uuid(2);
const artist = uuid(3);
const missing = uuid(4);
const track = 'https://youtu.be/oQiRufzWjlo';
const canonical = 'https://www.youtube.com/watch?v=oQiRufzWjlo';
const collision = 'https://www.youtube.com/watch?v=BZs-Uvjucno';
const taken = 'https://music.yandex.by/album/11/track/22';
const soundcloud = 'https://soundcloud.com/artist/song';
const apple = 'https://music.apple.com/kz/song/1712189666';
const spotify = 'https://open.spotify.com/track/6icIjb8hJm3BoiCubO2ZvI';
const timestamp = '2020-01-01T00:00:00Z';

function url(resource: string, attributes = {}) {
  return {
    'target-type': 'url',
    type: 'free streaming',
    direction: 'forward',
    end: null,
    ended: false,
    url: { id: uuid(100), resource },
    ...attributes,
  };
}

function recording(
  id: string | undefined,
  relations: ReturnType<typeof url>[],
  credit = artist,
) {
  return {
    id,
    'artist-credit': [{ artist: { id: credit, country: 'KZ' } }],
    relations,
  };
}

it('joins exact MBIDs in batches and isolates approved links from candidates and conflicts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mb-playback-'));
  try {
    const standalone = join(root, 'recording.jsonl');
    const release = join(root, 'release.jsonl');
    await writeFile(
      standalone,
      [
        recording(local, [
          url(track),
          url(collision),
          url(taken),
          url(soundcloud),
          url(apple),
          url(spotify, { ended: true }),
          url(spotify, { end: '2021' }),
          url(spotify, { direction: 'backward' }),
          url(spotify, { 'type-id': uuid(90) }),
          url('https://music.yandex.ru/artist/123'),
          url('https://open.spotify.com/album/6icIjb8hJm3BoiCubO2ZvI'),
        ]),
        recording(undefined, [url(spotify)]),
        recording(missing, [url(spotify)]),
        recording(
          local,
          [url('https://www.youtube.com/watch?v=0123456789A')],
          uuid(9),
        ),
        recording(uuid(89), []),
      ]
        .map((row) => JSON.stringify(row))
        .join('\n'),
    );
    await writeFile(
      release,
      JSON.stringify({
        id: uuid(5),
        'artist-credit': [{ artist: { id: uuid(9) } }],
        media: [
          {
            tracks: [
              { recording: recording(local, [url(canonical)]) },
              {
                recording: recording(guest, [
                  url(collision),
                  url('https://music.yandex.ru/album/11/track/23'),
                ]),
              },
            ],
          },
        ],
        relations: [url('https://www.youtube.com/watch?v=11111111111')],
      }),
    );
    const manifest = playbackManifestSchema.parse({
      version: 1,
      observedAt: timestamp,
      entries: [
        {
          recordingMbid: local,
          artistMbids: [artist],
          kind: 'EXTERNAL_LINK',
          platform: 'youtube',
          uri: canonical,
          isrc: 'RUB421500192',
          evidence: [canonical],
          note: 'Isolated test fixture',
        },
      ],
    });
    const run = async (
      label: string,
      batch: number,
      countries?: string[],
      approvals = manifest,
    ) => {
      const catalog: Pick<
        PlaybackCatalog,
        'connect' | 'recordings' | 'owners' | 'sqlQueries'
      > = {
        sqlQueries: 0,
        connect: () => Promise.resolve(),
        recordings(rows) {
          expect(rows.length).toBeLessThanOrEqual(batch);
          this.sqlQueries++;
          return Promise.resolve(
            rows
              .filter(({ mbid }) => mbid === local || mbid === guest)
              .map(({ mbid, isrcs }) => ({
                mbid,
                recordingId: mbid === local ? 1 : 2,
                artistMbids: [artist],
                countries: mbid === local ? ['RU', 'BY'] : ['JP'],
                isrcs: isrcs.filter((code) => code === 'RUB421500192'),
              })),
          );
        },
        owners(rows) {
          expect(rows.length).toBeLessThanOrEqual(batch);
          this.sqlQueries++;
          return Promise.resolve(
            rows
              .filter(({ id }) => id === '22')
              .map((row) => ({
                ...row,
                recordingId: 7,
              })),
          );
        },
      };
      return extractPlayback(
        {
          inputs: [
            { entity: 'recording', path: standalone },
            { entity: 'release', path: release },
          ],
          output: join(root, label),
          timestamp,
          batch,
          maxLines: 4,
          approvals,
          countries,
          signal: new AbortController().signal,
        },
        catalog,
      );
    };
    const filtered = await run('filtered', 2, ['RU', 'BY', 'KZ']);
    expect(filtered).toMatchObject({
      linesRead: 5,
      uniqueRecordingMbids: 3,
      matchedRecordingMbids: 2,
      missingRecordingMbids: 1,
      candidates: 3,
      confirmed: 1,
      duplicates: 1,
      byPlatform: { youtube: 1, 'apple-music': 1, soundcloud: 1 },
      byCountry: { RU: 3, BY: 3 },
      rejections: {
        MISSING_OR_INVALID_MBID: 1,
        RECORDING_NOT_FOUND: 1,
        DUMP_ID_CONFLICT: 2,
        CATALOG_ID_CONFLICT: 1,
        CREDIT_MISMATCH: 1,
        COUNTRY_FILTER: 1,
        URL_POLICY: 2,
        RELATION_INACTIVE: 2,
        RELATION_DIRECTION: 1,
        RELATION_TYPE: 1,
      },
    });
    expect(
      JSON.parse(
        await readFile(join(root, 'filtered', 'manifest.json'), 'utf8'),
      ),
    ).toEqual(manifest);
    const provenance = await readFile(
      join(root, 'filtered', 'provenance.jsonl'),
      'utf8',
    );
    expect(provenance).toContain(`"releaseMbid":"${uuid(5)}"`);
    const repeat = await run('repeat', 500, ['RU', 'BY', 'KZ']);
    expect(repeat.sqlQueries).toBeLessThan(filtered.sqlQueries);
    for (const artifact of [
      'candidates.jsonl',
      'provenance.jsonl',
      'manifest.json',
    ])
      expect(await readFile(join(root, 'repeat', artifact), 'utf8')).toEqual(
        await readFile(join(root, 'filtered', artifact), 'utf8'),
      );

    const global = await run('global', 2, undefined, {
      ...manifest,
      entries: [{ ...manifest.entries[0], recordingMbid: guest }],
    });
    expect(global).toMatchObject({
      candidates: 4,
      confirmed: 0,
      byCountry: { JP: 1 },
    });
    expect(global.unmatchedApprovals).toHaveLength(1);
    await expect(
      readFile(join(root, 'global', 'manifest.json')),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
