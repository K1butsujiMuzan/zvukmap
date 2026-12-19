import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import type { PageQuery } from './map.dto.js';

export function positiveInt32(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) {
    throw new BadRequestException('Identifier is outside the supported range');
  }
  return id;
}

export function pagination(query: PageQuery, ...scope: unknown[]) {
  const limit = Number(query.limit ?? 250);
  const scopeHash = createHash('sha256')
    .update(JSON.stringify(['v1', ...scope]))
    .digest('base64url');
  let after = 0;
  if (query.cursor !== undefined) {
    const [position, hash] = query.cursor.split('.');
    if (hash !== scopeHash) {
      throw new BadRequestException('Cursor does not match the query');
    }
    after = positiveInt32(position);
  }
  return {
    after,
    take: limit + 1,
    finish<T extends { id: number }>(rows: T[]) {
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          last && rows.length > limit ? `${last.id}.${scopeHash}` : null,
      };
    },
  };
}
