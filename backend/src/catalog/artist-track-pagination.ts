import { createHash } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { positiveInt32 } from '../map/pagination.js';
import type { MusicPageQuery } from './artist-music.dto.js';

export function artistTrackPagination(
  query: MusicPageQuery,
  artistId: number,
  releaseId: number,
) {
  const limit = Number(query.limit ?? 50);
  const hash = createHash('sha256')
    .update(JSON.stringify(['artist-release-tracks-v1', artistId, releaseId]))
    .digest('base64url');
  let mediumPosition = 0;
  let trackPosition = 0;
  if (query.cursor !== undefined) {
    const [medium, track, scope, extra] = query.cursor.split('.');
    if (!medium || !track || scope !== hash || extra !== undefined)
      throw new BadRequestException('Cursor does not match the query');
    mediumPosition = positiveInt32(medium);
    trackPosition = track === '0' ? 0 : positiveInt32(track);
  }
  return {
    mediumPosition,
    trackPosition,
    take: limit + 1,
    finish<T extends { mediumPosition: number; trackPosition: number }>(
      rows: T[],
    ) {
      const items = rows.slice(0, limit);
      const last = items.at(-1);
      return {
        items,
        nextCursor:
          last && rows.length > limit
            ? `${last.mediumPosition}.${last.trackPosition}.${hash}`
            : null,
      };
    },
  };
}
