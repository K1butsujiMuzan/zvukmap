import { afterEach, describe, expect, it, vi } from 'vitest';
import { AggregateCache } from './aggregate-cache.js';

afterEach(() => vi.useRealTimers());

describe('AggregateCache', () => {
  it('shares pending reads by key and refreshes changed geography after TTL', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const cache = new AggregateCache<number>(2);
    let linkedArtists = 1;
    const load = vi.fn(async () => linkedArtists);
    const first = cache.get('country', load);
    expect(cache.get('country', load)).toBe(first);
    expect(
      await Promise.all([first, cache.get('city', async () => 0)]),
    ).toEqual([1, 0]);

    linkedArtists = 2;
    vi.advanceTimersByTime(29_999);
    expect(await cache.get('country', load)).toBe(1);
    vi.advanceTimersByTime(1);
    expect(await cache.get('country', load)).toBe(2);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('bounds cache entries and retries rejected reads', async () => {
    const cache = new AggregateCache<number>(1);
    const load = vi.fn(async () => 1);
    await expect(
      cache.get('a', async () => {
        throw new Error('read failed');
      }),
    ).rejects.toThrow('read failed');
    await cache.get('a', load);
    await cache.get('b', load);
    await cache.get('a', load);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('bounds pending entries and does not cache a snapshot older than TTL', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const cache = new AggregateCache<number>(1);
    let finish!: () => void;
    const promise = new Promise<number>((resolve) => {
      finish = () => resolve(1);
    });
    const first = cache.get('a', () => promise);
    const overflow = vi.fn(async () => 2);
    await cache.get('b', overflow);
    await cache.get('b', overflow);
    expect(overflow).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(30_000);
    finish();
    expect(await first).toBe(1);
    expect(await cache.get('a', async () => 3)).toBe(3);
  });
});
