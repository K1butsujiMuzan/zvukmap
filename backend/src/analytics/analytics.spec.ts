import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AnalyticsService } from './analytics.service.js';
import { comparisonStats, overviewStats } from './analytics.sql.js';

describe('analytics queries and cache keys', () => {
  it('keeps cohort and per-genre geography joins out of the default SQL', () => {
    const world = overviewStats().text;
    expect(world).not.toContain('selected_artists AS');
    expect(world).not.toContain('genre_geography AS');
    expect(overviewStats({ includeGenreGeography: true }).text).toContain(
      'genre_geography AS',
    );
    expect(comparisonStats('COUNTRY', ['RUS', 'BRA'], {}).text).not.toContain(
      'FROM artist_genre agn',
    );
  });

  it('shares comparison reads for equivalent filters and preserves ID order in the key', async () => {
    const genreCount = vi.fn().mockResolvedValue(2);
    const queryRaw = vi.fn().mockResolvedValue([
      { id: 'RUS', name: 'Russia', artistCount: 0n, series: [] },
      { id: 'BRA', name: 'Brazil', artistCount: 0n, series: [] },
    ]);
    const service = new AnalyticsService({
      genre: { count: genreCount },
      $queryRaw: queryRaw,
    } as unknown as PrismaService);
    const ids = ['RUS', 'BRA'];
    const first = service.compare({
      kind: 'country',
      ids,
      genreIds: ['rock', 'jazz', 'rock'],
      artistKinds: ['GROUP', 'PERSON'],
    });
    const equivalent = service.compare({
      kind: 'country',
      ids,
      genreIds: ['jazz', 'rock'],
      artistKinds: ['PERSON', 'GROUP'],
    });
    expect(equivalent).toBe(first);
    await first;
    const reversed = await service.compare({
      kind: 'country',
      ids: [...ids].reverse(),
      genreIds: ['jazz', 'rock'],
      artistKinds: ['PERSON', 'GROUP'],
    });
    expect(reversed.items.map(({ area }) => area.id)).toEqual(['BRA', 'RUS']);
    expect(queryRaw).toHaveBeenCalledTimes(2);
  });

  it('keeps zero for an exact empty worldwide slice and normalizes disabled geography', async () => {
    const queryRaw = vi.fn().mockResolvedValue([{ artistCount: 0n }]);
    const service = new AnalyticsService({
      $queryRaw: queryRaw,
    } as unknown as PrismaService);
    const first = service.overview({});
    expect(service.overview({ includeGenreGeography: 'false' })).toBe(first);
    expect(await first).toEqual({
      artistCount: 0,
      artistTypes: null,
      geography: null,
      genres: null,
    });
    expect(queryRaw).toHaveBeenCalledOnce();
  });
});
