import { nameKey } from '../common/name-key.js';
import { catalogPagination } from './catalog-pagination.js';
import { substringPattern } from './catalog-sql.js';

describe('catalog search and pagination', () => {
  it('uses the same Unicode normalization as import and escapes LIKE characters', () => {
    expect(nameKey('  CAFÉ   ЁЛКА  ')).toBe('café ёлка');
    expect(nameKey('cafe\u0301')).toBe('café');
    expect(substringPattern('a%_!\\b')).toBe('%a!%!_!!\\b%');
  });

  it('carries an exact sort key and binds the cursor to its filters and sort', () => {
    const scope = ['rock'];
    const position = { id: 5, key: '999999999999999999.000001' };
    const { nextCursor: cursor } = catalogPagination(
      { limit: '1' },
      'popularity',
      scope,
    ).finish([position, { id: 6, key: null }]);
    if (!cursor) throw new Error('Expected a cursor');
    expect(
      catalogPagination({ cursor, limit: '50' }, 'popularity', scope).after,
    ).toEqual(position);
    expect(() => catalogPagination({ cursor }, 'popularity', ['jazz'])).toThrow(
      'does not match',
    );
    expect(() => catalogPagination({ cursor }, 'name', scope)).toThrow(
      'does not match',
    );
    expect(() =>
      catalogPagination(
        { cursor: cursor.replace(/^[^.]+/u, '2147483648') },
        'popularity',
        scope,
      ),
    ).toThrow('outside the supported range');
  });

  it('round-trips an unknown popularity position and a Unicode name', () => {
    for (const [sort, key] of [
      ['popularity', null],
      ['name', 'ё. café 🚀'],
    ] as const) {
      const position = { id: 9, key };
      const { nextCursor: cursor } = catalogPagination(
        { limit: '1' },
        sort,
        [],
      ).finish([position, { id: 10, key }]);
      if (!cursor) throw new Error('Expected a cursor');
      expect(catalogPagination({ cursor }, sort, []).after).toEqual(position);
    }
  });
});
