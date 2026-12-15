import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicBrainzClientOptions } from './client.js';

const MBID = 'b10bbbfc-cf9e-42e0-be17-e2c3e1d2600d';
const AREA = '8a754a16-0027-3a29-b6d7-2b40ea0481ed';
const ARTIST = { id: MBID, name: 'Example artist' };
const USER_AGENT = 'MusicMapTest/1.0 ( maintainer@example.test )';
let MusicBrainzClient: typeof import('./client.js').MusicBrainzClient;

function mockClient(overrides: Partial<MusicBrainzClientOptions> = {}) {
  const fetch = vi.fn<typeof globalThis.fetch>();
  const client = new MusicBrainzClient({
    userAgent: USER_AGENT,
    fetch,
    ...overrides,
  });
  return { fetch, client };
}

function calledUrl(fetch: ReturnType<typeof mockClient>['fetch'], call = 0) {
  const url = fetch.mock.calls[call]?.[0];
  if (!(url instanceof URL)) throw new Error('Expected fetch to receive a URL');
  return url;
}

function pendingUntilAbort(signal?: AbortSignal | null): Promise<never> {
  return new Promise((_, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason), {
      once: true,
    });
  });
}

beforeEach(async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-15T12:00:00Z'));
  vi.resetModules();
  ({ MusicBrainzClient } = await import('./client.js'));
});

afterEach(() => vi.useRealTimers());

describe('MusicBrainz API requests and responses', () => {
  it('searches internationally, preserving provider facts and using the actual page length', async () => {
    const { client, fetch } = mockClient();
    fetch.mockResolvedValueOnce(
      Response.json({
        count: 10,
        offset: 2,
        artists: [
          {
            ...ARTIST,
            id: MBID.toUpperCase(),
            type: 'New provider type',
            'begin-area': { name: 'Some area' },
            'life-span': { begin: '1970-03', ended: false },
            aliases: [{ name: 'Alias', locale: 'ja' }],
            tags: [{ name: 'rock', count: 0 }],
            unknownField: 42,
          },
        ],
      }),
    );
    fetch.mockResolvedValueOnce(
      Response.json({ count: 10, offset: 3, artists: [] }),
    );

    const page = await client.searchArtistsByCountry(' jp ', {
      limit: 3,
      offset: 2,
    });
    expect(page).toMatchObject({
      total: 10,
      offset: 2,
      nextOffset: 3,
      items: [
        {
          mbid: MBID,
          type: 'New provider type',
          countryCode: null,
          area: null,
          beginArea: { name: 'Some area', mbid: null },
          endArea: null,
          lifeSpan: { begin: '1970-03', end: null, ended: false },
          aliases: [{ name: 'Alias', locale: 'ja' }],
          tags: [{ name: 'rock', voteCount: 0 }],
          genres: null,
          relationships: null,
        },
      ],
    });
    expect(page.items[0]).not.toHaveProperty('unknownField');
    expect(page.items[0]).not.toHaveProperty('activeFromYear');
    const url = calledUrl(fetch);
    expect(url.origin + url.pathname).toBe(
      'https://musicbrainz.org/ws/2/artist',
    );
    expect(Object.fromEntries(url.searchParams)).toEqual({
      query: 'country:JP',
      limit: '3',
      offset: '2',
      fmt: 'json',
    });
    expect(fetch.mock.calls[0]?.[1]).toMatchObject({
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      redirect: 'manual',
    });

    const terminal = client.searchArtistsByCountry('JP', { offset: 3 });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(terminal).resolves.toMatchObject({
      items: [],
      total: 10,
      offset: 3,
      nextOffset: null,
      stopReason: 'empty_page',
    });
  });

  it('shortens the last search page and reports the search window separately from the total', async () => {
    const { client, fetch } = mockClient();
    fetch.mockResolvedValueOnce(
      Response.json({ count: 15_000, offset: 499, artists: [ARTIST] }),
    );
    await expect(
      client.searchArtistsByCountry('RU', { limit: 100, offset: 499 }),
    ).resolves.toMatchObject({
      total: 15_000,
      nextOffset: null,
      stopReason: 'search_window',
    });
    expect(calledUrl(fetch).searchParams.get('limit')).toBe('1');
    await expect(
      client.searchArtistsByCountry('RU', { offset: 500 }),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('looks up artist details and preserves typed relationships and distinct genres', async () => {
    const { client, fetch } = mockClient();
    fetch.mockResolvedValueOnce(
      Response.json({
        ...ARTIST,
        aliases: [],
        genres: [{ id: AREA, name: 'rock', count: 3 }],
        tags: [{ name: 'british' }],
        relations: [
          {
            'target-type': 'artist',
            artist: ARTIST,
            type: 'member of band',
            direction: 'backward',
            begin: '2020',
            attributes: ['guitar'],
          },
          {
            'target-type': 'url',
            url: { id: AREA, resource: 'https://example.test/music' },
          },
          { 'target-type': 'some-new-type' },
        ],
      }),
    );

    await expect(client.getArtist(MBID.toUpperCase())).resolves.toMatchObject({
      aliases: [],
      genres: [{ mbid: AREA, name: 'rock', voteCount: 3 }],
      tags: [{ name: 'british', voteCount: null }],
      relationships: [
        {
          targetType: 'artist',
          artist: { mbid: MBID },
          direction: 'backward',
          begin: '2020',
          attributes: ['guitar'],
        },
        { url: { mbid: AREA, resource: 'https://example.test/music' } },
        { targetType: 'some-new-type', artist: null, area: null, url: null },
      ],
    });
    const url = calledUrl(fetch);
    expect(url.pathname).toBe(`/ws/2/artist/${MBID}`);
    expect(url.searchParams.get('inc')).toBe(
      'aliases+genres+tags+artist-rels+area-rels+url-rels',
    );
  });

  it('looks up area codes and pages the official genre directory', async () => {
    const { client, fetch } = mockClient();
    fetch.mockResolvedValueOnce(
      Response.json({
        id: AREA,
        name: 'Example area',
        'iso-3166-1-codes': ['GB'],
      }),
    );
    fetch.mockResolvedValueOnce(
      Response.json({
        'genre-count': 7,
        'genre-offset': 6,
        genres: [{ id: MBID, name: 'Example genre' }],
      }),
    );

    await expect(client.getArea(AREA)).resolves.toMatchObject({
      mbid: AREA,
      iso3166Alpha2: ['GB'],
    });
    const area = calledUrl(fetch);
    expect(area.pathname).toBe(`/ws/2/area/${AREA}`);
    expect(area.searchParams.get('inc')).toBe('aliases+area-rels');
    const genres = client.getGenres({ limit: 100, offset: 6 });
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(genres).resolves.toEqual({
      total: 7,
      offset: 6,
      nextOffset: null,
      stopReason: 'reported_end',
      items: [
        {
          mbid: MBID,
          name: 'Example genre',
          voteCount: null,
          disambiguation: null,
        },
      ],
    });
    const url = calledUrl(fetch, 1);
    expect(url.pathname).toBe('/ws/2/genre/all');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: '100',
      offset: '6',
      fmt: 'json',
    });
  });

  it('rejects invalid input without calling the API', async () => {
    const { client, fetch } = mockClient();
    expect(() => new MusicBrainzClient({ userAgent: 'MusicMap' })).toThrow();
    expect(
      () =>
        new MusicBrainzClient({ userAgent: USER_AGENT, maxRetries: Infinity }),
    ).toThrow();
    await expect(client.getArtist('../other')).rejects.toMatchObject({
      code: 'invalid_input',
    });
    await expect(
      client.searchArtistsByCountry('US OR *:*'),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(
      client.searchArtistsByCountry('RU', { limit: 101 }),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(client.getGenres({ offset: -1 })).rejects.toMatchObject({
      code: 'invalid_input',
    });
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    () => new Response('private response body'),
    () =>
      Response.json({
        count: 1,
        offset: 0,
        artists: [{ ...ARTIST, id: 'bad-id' }],
      }),
    () => Response.json({ count: 20, offset: 5, artists: [ARTIST] }),
    () =>
      Response.json({
        count: 1,
        offset: 0,
        artists: [{ ...ARTIST, tags: 'unexpected' }],
      }),
  ])(
    'rejects incompatible search responses without leaking them or retrying',
    async (response) => {
      const { client, fetch } = mockClient();
      fetch.mockResolvedValueOnce(response());
      await expect(client.searchArtistsByCountry('RU')).rejects.toMatchObject({
        code: 'invalid_response',
        message: 'MusicBrainz: invalid_response',
      });
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );
});

describe('MusicBrainz transport', () => {
  it.each(['3', 'Tue, 15 Dec 2026 12:00:03 GMT'])(
    'shares rate and Retry-After (%s) across clients',
    async (header) => {
      const starts: number[] = [];
      const { client, fetch } = mockClient();
      const other = new MusicBrainzClient({ userAgent: USER_AGENT, fetch });
      fetch.mockImplementation(async () => {
        starts.push(performance.now());
        if (starts.length === 1)
          return new Response('limited', {
            status: 429,
            headers: { 'Retry-After': header },
          });
        return Response.json(ARTIST);
      });

      const calls = Promise.all([
        client.getArtist(MBID),
        other.getArtist(MBID),
      ]);
      await vi.advanceTimersByTimeAsync(2_999);
      expect(starts).toEqual([0]);
      await vi.advanceTimersByTimeAsync(1_001);
      await calls;
      expect(starts).toEqual([0, 3_000, 4_000]);
    },
  );

  it('backs off after network failures and temporary 5xx and stops at the retry limit', async () => {
    const { client, fetch } = mockClient();
    const starts: number[] = [];
    fetch.mockImplementation(async () => {
      starts.push(performance.now());
      if (starts.length === 1) throw new TypeError('internal transport detail');
      return new Response('unavailable', { status: 503 });
    });
    const result = expect(client.getArtist(MBID)).rejects.toMatchObject({
      code: 'unavailable',
      status: 503,
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await result;
    expect(starts).toEqual([0, 1_000, 3_000]);
  });

  it.each([
    [301, 'http'],
    [404, 'not_found'],
    [501, 'http'],
  ])('fails HTTP %s without retrying', async (status, code) => {
    const { client, fetch } = mockClient();
    fetch.mockResolvedValueOnce(new Response('provider detail', { status }));
    await expect(client.getArtist(MBID)).rejects.toMatchObject({
      code,
      status,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('classifies a final 429 without sending another attempt', async () => {
    const { client, fetch } = mockClient({ maxRetries: 0 });
    fetch.mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(client.getArtist(MBID)).rejects.toMatchObject({
      code: 'rate_limited',
      status: 429,
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('cancels while queued and ignores the private abort reason', async () => {
    const { client, fetch } = mockClient();
    fetch.mockResolvedValueOnce(Response.json(ARTIST));
    await client.getArtist(MBID);
    const controller = new AbortController();
    const result = expect(
      client.getArtist(MBID, controller.signal),
    ).rejects.toMatchObject({
      code: 'aborted',
      message: 'MusicBrainz: aborted',
    });
    controller.abort('private reason');
    await result;
    await vi.advanceTimersByTimeAsync(3_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('cancels a request in flight without retrying', async () => {
    const { client, fetch } = mockClient();
    fetch.mockImplementation((_url, init) => pendingUntilAbort(init?.signal));
    const controller = new AbortController();
    const result = expect(
      client.getArtist(MBID, controller.signal),
    ).rejects.toMatchObject({ code: 'aborted' });
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    await result;
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it.each(['headers', 'body'])('times out while reading %s', async (stage) => {
    const { client, fetch } = mockClient({ timeoutMs: 200, maxRetries: 0 });
    fetch.mockImplementation(async (_url, init) => {
      if (stage === 'headers') return pendingUntilAbort(init?.signal);
      const response = new Response();
      vi.spyOn(response, 'json').mockImplementation(() =>
        pendingUntilAbort(init?.signal),
      );
      return response;
    });
    const result = expect(client.getArtist(MBID)).rejects.toMatchObject({
      code: 'timeout',
    });
    await vi.advanceTimersByTimeAsync(200);
    await result;
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
