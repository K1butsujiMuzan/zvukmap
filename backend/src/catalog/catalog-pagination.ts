import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { positiveInt32 } from '../map/pagination.js';
import { metricValue } from './catalog.dto.js';
import type { CatalogQuery, CatalogSort } from './catalog.dto.js';
import { historicalCursorKey, priorityCursorKey } from './catalog-priority.js';

export interface CatalogPosition {
  id: number;
  key: string | null;
}

export function catalogPagination(
  query: Pick<CatalogQuery, 'limit' | 'cursor'>,
  sort: CatalogSort | 'cityConnection' | 'priority',
  scope: readonly unknown[],
  historical = false,
) {
  const limit = Number(query.limit ?? 50);
  const hash = createHash('sha256')
    .update(JSON.stringify(['artists-v1', sort, scope]))
    .digest('base64url');
  let after: CatalogPosition | undefined;
  if (query.cursor !== undefined) {
    const [id, encoded, scopeHash, extra] = query.cursor.split('.');
    if (!id || !encoded || scopeHash !== hash || extra !== undefined)
      throw new BadRequestException('Cursor does not match the query');

    const key =
      sort === 'popularity' && encoded === '-'
        ? null
        : Buffer.from(encoded, 'base64url').toString('utf8');
    if (
      key !== null &&
      (!key ||
        key.includes('\0') ||
        Buffer.from(key).toString('base64url') !== encoded ||
        (sort === 'name' && Buffer.byteLength(key) > 1024) ||
        (sort === 'cityConnection' && key !== '0' && key !== '1') ||
        (sort === 'priority' &&
          !(historical ? historicalCursorKey : priorityCursorKey).test(key)) ||
        (sort === 'popularity' && !metricValue.test(key)))
    ) {
      throw new BadRequestException('Invalid cursor position');
    }
    after = { id: positiveInt32(id), key };
  }
  return {
    after,
    take: limit + 1,
    finish<T extends CatalogPosition>(this: void, rows: T[]) {
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      const nextCursor =
        last && rows.length > limit
          ? `${last.id}.${last.key === null ? '-' : Buffer.from(last.key).toString('base64url')}.${hash}`
          : null;
      return { items, nextCursor };
    },
  };
}
