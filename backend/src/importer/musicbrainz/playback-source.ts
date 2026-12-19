import { z } from 'zod';
import {
  normalizePlayback,
  playbackPlatforms,
} from '../../catalog/playback-policy.js';

const mbid = z.uuid().toLowerCase();
const recording = z.object({
  id: mbid,
  title: z.unknown().optional(),
  length: z.unknown().optional(),
  'artist-credit': z.unknown().optional(),
  relations: z.unknown().optional(),
});
const artistCredit = z
  .array(z.object({ artist: z.object({ id: mbid }) }))
  .min(1)
  .max(16);
const streamingTypes = new Map([
  ['free streaming', '7e41ef12-a124-4324-afdb-fdbae687a89c'],
  ['streaming', 'b5f3058a-666c-406f-aafb-f9249fc7b122'],
]);

export type PlaybackEntity = 'recording' | 'release';
export const compareMbids = (left: string, right: string) =>
  left.localeCompare(right, 'en');
type Platform = (typeof playbackPlatforms)[number];
export type SourcePosition = {
  entity: PlaybackEntity;
  line: number;
  releaseMbid?: string;
  mediumIndex?: number;
  trackList?: 'tracks' | 'pregap' | 'data-tracks';
  trackIndex?: number;
};
export type Claim = {
  recordingMbid: string;
  title: string | null;
  durationMs: number | null;
  artistMbids: string[] | null;
  platform: Platform;
  namespace: string;
  id: string;
  uri: string;
  origin: SourcePosition & {
    relationIndex: number;
    relationType: string;
    urlMbid: string | null;
    rawUrl: string;
  };
};

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function* sourceRecordings(
  value: unknown,
  entity: PlaybackEntity,
  line: number,
  reject: (reason: string) => void,
): Generator<{ value: unknown; position: SourcePosition }> {
  if (entity === 'recording') {
    yield { value, position: { entity, line } };
    return;
  }
  const { id, media } = object(value);
  const release = mbid.safeParse(id);
  if (!release.success || !Array.isArray(media)) {
    reject('INVALID_RELEASE');
    return;
  }
  for (const [mediumIndex, medium] of media.entries()) {
    const disc = object(medium);
    for (const trackList of ['tracks', 'pregap', 'data-tracks'] as const) {
      const tracks: unknown =
        trackList === 'pregap' && disc.pregap != null
          ? [disc.pregap]
          : disc[trackList];
      if (!Array.isArray(tracks)) continue;
      for (const [trackIndex, track] of tracks.entries()) {
        yield {
          value: object(track).recording,
          position: {
            entity,
            line,
            releaseMbid: release.data,
            mediumIndex,
            trackList,
            trackIndex,
          },
        };
      }
    }
  }
}

export function readPlaybackRecording(
  raw: unknown,
  position: SourcePosition,
  see: (id: string) => void,
  claim: (value: Claim) => void,
  reject: (reason: string) => void,
) {
  const parsed = recording.safeParse(raw);
  if (!parsed.success) {
    reject('MISSING_OR_INVALID_MBID');
    return;
  }
  const row = parsed.data;
  see(row.id);
  if (row.relations == null) return;
  if (!Array.isArray(row.relations)) {
    reject('INVALID_RELATIONS');
    return;
  }
  const rawCredits = row['artist-credit'];
  const credits =
    Array.isArray(rawCredits) && rawCredits.length <= 16
      ? artistCredit.safeParse(rawCredits)
      : null;
  const artistMbids = credits?.success
    ? [...new Set(credits.data.map(({ artist }) => artist.id))].sort(
        compareMbids,
      )
    : null;
  const title = typeof row.title === 'string' ? row.title.slice(0, 512) : null;
  const durationMs =
    typeof row.length === 'number' &&
    Number.isSafeInteger(row.length) &&
    row.length > 0
      ? row.length
      : null;
  for (const [relationIndex, rawRelation] of row.relations.entries()) {
    const rel = object(rawRelation);
    if (rel['target-type'] !== 'url') continue;
    const type = typeof rel.type === 'string' ? rel.type : '';
    const typeId = streamingTypes.get(type);
    if (!typeId || (rel['type-id'] != null && rel['type-id'] !== typeId)) {
      reject('RELATION_TYPE');
      continue;
    }
    if (rel.direction !== 'forward') {
      reject('RELATION_DIRECTION');
      continue;
    }
    if (rel.ended !== false || rel.end != null) {
      reject('RELATION_INACTIVE');
      continue;
    }
    const url = object(rel.url);
    const rawUrl = url.resource;
    if (typeof rawUrl === 'string' && rawUrl.length <= 2048) {
      let accepted = false;
      for (const platform of playbackPlatforms) {
        const target = normalizePlayback(platform, 'EXTERNAL_LINK', rawUrl);
        if (!target) continue;
        const urlId = mbid.safeParse(url.id);
        claim({
          recordingMbid: row.id,
          title,
          durationMs,
          artistMbids,
          platform,
          namespace: target.namespace,
          id: target.id,
          uri: target.uri,
          origin: {
            ...position,
            relationIndex,
            relationType: type,
            urlMbid: urlId.data ?? null,
            rawUrl,
          },
        });
        accepted = true;
        break;
      }
      if (accepted) continue;
    }
    reject('URL_POLICY');
  }
}
