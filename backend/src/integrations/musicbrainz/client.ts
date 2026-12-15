import { z } from 'zod';
import {
  areaSchema,
  artistSchema,
  artistSearchSchema,
  genrePageSchema,
  mbidSchema,
} from './dto.js';
import {
  MusicBrainzError,
  MusicBrainzHttp,
  type MusicBrainzClientOptions,
} from './http.js';
import { normalizeArea, normalizeArtist, normalizeGenre } from './normalize.js';

export {
  MusicBrainzError,
  type MusicBrainzClientOptions,
  type MusicBrainzErrorCode,
} from './http.js';
export type {
  MusicBrainzArea,
  MusicBrainzArtist,
  MusicBrainzGenre,
} from './normalize.js';

const countrySchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z]{2}$/);
const ARTIST_SEARCH_WINDOW = 500;
const pagingSchema = z.object({
  limit: z.int().min(1).max(100).default(25),
  offset: z
    .int()
    .min(0)
    .max(Number.MAX_SAFE_INTEGER - 100)
    .default(0),
});

export interface MusicBrainzPageOptions {
  limit?: number;
  offset?: number;
  signal?: AbortSignal;
}

export interface MusicBrainzPage<T> {
  items: T[];
  total: number;
  offset: number;
  nextOffset: number | null;
  stopReason: 'reported_end' | 'empty_page' | 'search_window' | null;
}

function parseInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new MusicBrainzError('invalid_input');
  return parsed.data;
}

function makePage<T>(
  items: T[],
  total: number,
  responseOffset: number,
  requested: z.infer<typeof pagingSchema>,
  searchWindow?: number,
): MusicBrainzPage<T> {
  if (responseOffset !== requested.offset || items.length > requested.limit) {
    throw new MusicBrainzError('invalid_response');
  }

  const end = responseOffset + items.length;
  let stopReason: MusicBrainzPage<T>['stopReason'] = null;
  if (end >= total) stopReason = 'reported_end';
  else if (items.length === 0) stopReason = 'empty_page';
  else if (searchWindow !== undefined && end >= searchWindow)
    stopReason = 'search_window';
  return {
    items,
    total,
    offset: responseOffset,
    nextOffset: stopReason === null ? end : null,
    stopReason,
  };
}

export class MusicBrainzClient {
  private readonly http: MusicBrainzHttp;

  constructor(options: MusicBrainzClientOptions) {
    this.http = new MusicBrainzHttp(options);
  }

  async searchArtistsByCountry(
    country: string,
    options: MusicBrainzPageOptions = {},
  ) {
    const countryCode = parseInput(countrySchema, country).toUpperCase();
    const page = parseInput(pagingSchema, options);
    if (page.offset >= ARTIST_SEARCH_WINDOW)
      throw new MusicBrainzError('invalid_input');
    page.limit = Math.min(page.limit, ARTIST_SEARCH_WINDOW - page.offset);
    const result = await this.http.get(
      'artist',
      {
        query: `country:${countryCode}`,
        limit: String(page.limit),
        offset: String(page.offset),
      },
      artistSearchSchema,
      options.signal,
    );
    return makePage(
      result.artists.map(normalizeArtist),
      result.count,
      result.offset,
      page,
      ARTIST_SEARCH_WINDOW,
    );
  }

  async getArtist(mbid: string, signal?: AbortSignal) {
    const id = parseInput(mbidSchema, mbid);
    const result = await this.http.get(
      `artist/${id}`,
      { inc: 'aliases+genres+tags+artist-rels+area-rels+url-rels' },
      artistSchema,
      signal,
    );
    return normalizeArtist(result);
  }

  async getArea(mbid: string, signal?: AbortSignal) {
    const id = parseInput(mbidSchema, mbid);
    const result = await this.http.get(
      `area/${id}`,
      { inc: 'aliases+area-rels' },
      areaSchema,
      signal,
    );
    return normalizeArea(result);
  }

  async getGenres(options: MusicBrainzPageOptions = {}) {
    const page = parseInput(pagingSchema, options);
    const result = await this.http.get(
      'genre/all',
      { limit: String(page.limit), offset: String(page.offset) },
      genrePageSchema,
      options.signal,
    );
    const items = result.genres.map((genre) => ({
      ...normalizeGenre(genre),
      mbid: genre.id,
    }));
    return makePage(items, result['genre-count'], result['genre-offset'], page);
  }
}
