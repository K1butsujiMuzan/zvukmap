import { pagination, positiveInt32 } from './pagination.js';

describe('map pagination', () => {
  it('uses the last returned ID rather than the lookahead row', () => {
    const { items, nextCursor } = pagination({ limit: '1' }, 'cities').finish([
      { id: 7 },
      { id: 12 },
    ]);
    expect(items).toEqual([{ id: 7 }]);
    if (!nextCursor) throw new Error('Expected a continuation cursor');
    const page = pagination({ cursor: nextCursor }, 'cities');
    expect(page.after).toBe(7);
    expect(page.finish([{ id: 12 }])).toEqual({
      items: [{ id: 12 }],
      nextCursor: null,
    });
    expect(() => pagination({ cursor: nextCursor }, 'countries')).toThrow(
      'Cursor does not match',
    );
  });

  it('bounds local IDs before sending them to PostgreSQL', () => {
    expect(positiveInt32('2147483647')).toBe(2147483647);
    for (const id of ['0', 'NaN', '1.1', '2147483648']) {
      expect(() => positiveInt32(id)).toThrow('outside the supported range');
    }
  });
});
