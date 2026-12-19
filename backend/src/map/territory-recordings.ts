import {
  mapLinkKinds,
  territoryMembers,
} from '../analytics/territory-artists.js';
import type { ArtistRecording } from '../catalog/artist-music.dto.js';
import {
  embedPlatforms,
  playbackPlatforms,
  previewPlatforms,
} from '../catalog/playback-policy.js';
import { loadPlayback } from '../catalog/recording-playback.js';
import { Prisma } from '../generated/prisma/client.js';
import type { AreaReference } from './map.dto.js';
import { pagination } from './pagination.js';
import type {
  TerritoryPlaybackFilter,
  TerritoryRecordingArtist,
  TerritoryRecordingsQuery,
} from './territory-recordings.dto.js';

type RecordingRow = Pick<ArtistRecording, 'title' | 'durationMs'> & {
  id: number;
};
type CreditRow = {
  recordingId: number;
  artistId: number;
  name: string;
  matchesArea: boolean;
};
const candidateBatch = 64;
const geographySample = 257;

export function territoryRecordingCandidates(
  areaId: number,
  after: number,
  take: number,
  now: Date,
  filter: TerritoryPlaybackFilter,
) {
  const activePlayback = Prisma.sql`
    p.platform = ANY(${playbackPlatforms}::text[])
    AND (p.expires_at IS NULL OR p.expires_at > ${now})
    AND (
      (${filter === 'ANY'} AND p.kind = 'EXTERNAL_LINK')
      OR (
        p.rights_ref ~ '[^[:space:]]'
        AND (
          (p.kind = 'EMBED' AND p.platform = ANY(${embedPlatforms}::text[]))
          OR (p.kind = 'PREVIEW' AND p.platform = ANY(${previewPlatforms}::text[]))
        )
      )
    )
  `;
  return Prisma.sql`
    WITH members AS MATERIALIZED (${territoryMembers([areaId])}),
    sampled AS MATERIALIZED (
      SELECT link.artist_id FROM members m
      JOIN LATERAL (
        SELECT ag.artist_id FROM artist_geo ag
        WHERE ag.area_id = m.member_id AND ag.kind = ANY(${mapLinkKinds}::text[])
        LIMIT ${geographySample}
      ) link ON true
      LIMIT ${geographySample}
    ),
    mode AS MATERIALIZED (
      SELECT count(*) = ${geographySample} AS broad FROM sampled
    ),
    candidates AS (
      SELECT DISTINCT p.recording_id
      FROM recording_playback p
      WHERE (SELECT broad FROM mode) AND p.recording_id > ${after}
        AND ${activePlayback}
      ORDER BY p.recording_id
    ),
    page AS MATERIALIZED (
      SELECT recording_id FROM (
        (SELECT c.recording_id FROM candidates c
        JOIN LATERAL (
          SELECT 1 FROM recording_artist ra
          JOIN artist_geo ag ON ag.artist_id = ra.artist_id
          WHERE ra.recording_id = c.recording_id
            AND ag.area_id IN (SELECT member_id FROM members)
            AND ag.kind = ANY(${mapLinkKinds}::text[])
          LIMIT 1
        ) matched ON true
        ORDER BY c.recording_id LIMIT ${take})
        UNION ALL
        (SELECT DISTINCT ra.recording_id
        FROM (
          SELECT DISTINCT artist_id FROM sampled WHERE NOT (SELECT broad FROM mode)
        ) local
        JOIN recording_artist ra ON ra.artist_id = local.artist_id
        WHERE ra.recording_id > ${after} AND EXISTS (
          SELECT 1 FROM recording_playback p
          WHERE p.recording_id = ra.recording_id AND ${activePlayback}
        )
        ORDER BY ra.recording_id LIMIT ${take})
      ) scoped
      ORDER BY recording_id
      LIMIT ${take}
    )
    SELECT r.id, r.title, r.duration_ms AS "durationMs"
    FROM page JOIN recording r ON r.id = page.recording_id
    ORDER BY r.id
  `;
}

export function territoryRecordingCredits(
  areaId: number,
  recordingIds: number[],
) {
  return Prisma.sql`
    WITH members AS MATERIALIZED (${territoryMembers([areaId])}),
    credits AS (
      SELECT DISTINCT recording_id, artist_id FROM recording_artist
      WHERE recording_id = ANY(${recordingIds}::integer[])
    )
    SELECT c.recording_id AS "recordingId", a.id AS "artistId", a.name,
           EXISTS (
             SELECT 1 FROM artist_geo ag WHERE ag.artist_id = a.id
               AND ag.area_id IN (SELECT member_id FROM members)
               AND ag.kind = ANY(${mapLinkKinds}::text[])
           ) AS "matchesArea"
    FROM credits c JOIN artist a ON a.id = c.artist_id
    ORDER BY c.recording_id, a.id
  `;
}

export async function territoryRecordingPage(
  tx: Prisma.TransactionClient,
  areaId: number,
  area: AreaReference,
  query: TerritoryRecordingsQuery,
) {
  const filter = query.playback ?? 'ANY';
  const page = pagination(
    { cursor: query.cursor, limit: query.limit ?? '20' },
    'territory-recordings',
    area.kind,
    area.id,
    filter,
  );
  const now = new Date();
  const accepted: (RecordingRow & Pick<ArtistRecording, 'playback'>)[] = [];
  let after = page.after;
  while (accepted.length < page.take) {
    const candidates = await tx.$queryRaw<RecordingRow[]>(
      territoryRecordingCandidates(areaId, after, candidateBatch, now, filter),
    );
    if (!candidates.length) break;
    const options = await loadPlayback(
      tx,
      candidates.map(({ id }) => id),
      now,
    );
    for (const candidate of candidates) {
      const playback = options.get(candidate.id);
      if (
        playback?.some(
          ({ kind }) => filter === 'ANY' || kind !== 'EXTERNAL_LINK',
        )
      )
        accepted.push({ ...candidate, playback });
    }
    if (candidates.length < candidateBatch) break;
    after = candidates[candidates.length - 1].id;
  }
  const { items, nextCursor } = page.finish(accepted);
  if (!items.length) return { items: [], nextCursor };
  const credits = await tx.$queryRaw<CreditRow[]>(
    territoryRecordingCredits(
      areaId,
      items.map(({ id }) => id),
    ),
  );
  const byRecording = new Map<number, TerritoryRecordingArtist[]>();
  for (const { recordingId, artistId, name, matchesArea } of credits) {
    const artists = byRecording.get(recordingId) ?? [];
    artists.push({ id: String(artistId), name, matchesArea });
    byRecording.set(recordingId, artists);
  }
  return {
    items: items.map(({ id, ...recording }) => ({
      ...recording,
      id: String(id),
      artists: byRecording.get(id) ?? [],
    })),
    nextCursor,
  };
}
