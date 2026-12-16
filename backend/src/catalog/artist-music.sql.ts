import { Prisma } from '../generated/prisma/client.js';

function editionAndRecordingCredits(artistId: number, after: number) {
  return Prisma.sql`
    SELECT credit.release_id AS id, 'RELEASE_CREDIT'::text AS type
    FROM release_artist credit
    WHERE credit.artist_id = ${artistId} AND credit.release_id > ${after}
    UNION ALL
    SELECT track.release_id AS id, 'RECORDING_CREDIT'::text AS type
    FROM (
      SELECT DISTINCT recording_id FROM recording_artist WHERE artist_id = ${artistId}
    ) credit
    JOIN release_track track ON track.recording_id = credit.recording_id
    WHERE track.release_id > ${after}
  `;
}

function scopedReleaseAssociations(artistId: number, scope: Prisma.Sql) {
  // Filter the candidate editions before looking up their credits.
  return Prisma.sql`
    WITH candidates AS MATERIALIZED (
      SELECT id, group_id FROM release WHERE ${scope}
    )
    SELECT edition.id, 'RELEASE_GROUP_CREDIT'::text AS type
    FROM candidates edition
    WHERE EXISTS (
      SELECT 1 FROM release_group_artist credit
      WHERE credit.release_group_id = edition.group_id AND credit.artist_id = ${artistId}
    )
    UNION ALL
    SELECT edition.id, 'RELEASE_CREDIT'::text AS type
    FROM candidates edition
    WHERE EXISTS (
      SELECT 1 FROM release_artist credit
      WHERE credit.release_id = edition.id AND credit.artist_id = ${artistId}
    )
    UNION ALL
    SELECT edition.id, 'RECORDING_CREDIT'::text AS type
    FROM candidates edition
    WHERE EXISTS (
      SELECT 1 FROM release_track track
      JOIN recording_artist credit ON credit.recording_id = track.recording_id
      WHERE track.release_id = edition.id AND credit.artist_id = ${artistId}
    )
  `;
}

export function artistReleaseGroups(
  artistId: number,
  after: number,
  take: number,
) {
  return Prisma.sql`
    WITH associations AS (
      SELECT credit.release_group_id AS id, 'RELEASE_GROUP_CREDIT'::text AS type
      FROM release_group_artist credit
      WHERE credit.artist_id = ${artistId} AND credit.release_group_id > ${after}
      UNION ALL
      SELECT edition.group_id AS id, credit.type
      FROM (${editionAndRecordingCredits(artistId, 0)}) credit
      JOIN release edition ON edition.id = credit.id
      WHERE edition.group_id > ${after}
    ), page AS (
      SELECT id, array_agg(DISTINCT type ORDER BY type) AS "associationTypes"
      FROM associations
      GROUP BY id
      ORDER BY id
      LIMIT ${take}
    )
    SELECT work.id, work.title, work.kind, work.first_release_year AS "firstReleaseYear", page."associationTypes",
      CASE WHEN art.group_id IS NOT NULL THEN jsonb_build_object(
        'imageUrl', 'https://coverartarchive.org/release/' || art.release_mbid || '/front-500',
        'source', art.source, 'releaseMbid', art.release_mbid,
        'sourceUrl', 'https://musicbrainz.org/release/' || art.release_mbid || '/cover-art'
      ) END AS cover
    FROM page JOIN release_group work ON work.id = page.id
    LEFT JOIN album_cover art ON art.group_id = work.id
    ORDER BY work.id
  `;
}

export function artistReleases(
  artistId: number,
  groupId: number | null,
  after: number,
  take: number,
) {
  const associations =
    groupId === null
      ? Prisma.sql`
          SELECT edition.id, 'RELEASE_GROUP_CREDIT'::text AS type
          FROM (
            SELECT DISTINCT release_group_id FROM release_group_artist WHERE artist_id = ${artistId}
          ) credit
          JOIN release edition ON edition.group_id = credit.release_group_id
          WHERE edition.id > ${after}
          UNION ALL
          ${editionAndRecordingCredits(artistId, after)}
        `
      : scopedReleaseAssociations(
          artistId,
          Prisma.sql`group_id = ${groupId} AND id > ${after}`,
        );
  return Prisma.sql`
    WITH page AS MATERIALIZED (
      SELECT credit.id, array_agg(DISTINCT credit.type ORDER BY credit.type) AS "associationTypes"
      FROM (${associations}) credit
      GROUP BY credit.id
      ORDER BY credit.id
      LIMIT ${take}
    )
    SELECT edition.id, edition.title, edition.release_year AS "releaseYear",
      edition.group_id AS "releaseGroupId", page."associationTypes"
    FROM page
    JOIN LATERAL (
      SELECT id, title, release_year, group_id FROM release WHERE id = page.id LIMIT 1
    ) edition ON true
    ORDER BY edition.id
  `;
}

export function artistRecordings(
  artistId: number,
  after: number,
  take: number,
) {
  return Prisma.sql`
    WITH page AS (
      SELECT DISTINCT recording_id FROM recording_artist
      WHERE artist_id = ${artistId} AND recording_id > ${after}
      ORDER BY recording_id
      LIMIT ${take}
    )
    SELECT recording.id, recording.title, recording.duration_ms AS "durationMs"
    FROM page JOIN recording ON recording.id = page.recording_id
    ORDER BY recording.id
  `;
}

export function artistReleaseAccess(artistId: number, releaseId: number) {
  return Prisma.sql`
    SELECT EXISTS (
      ${scopedReleaseAssociations(artistId, Prisma.sql`id = ${releaseId}`)}
    ) AS allowed
  `;
}

export function artistReleaseTracks(
  releaseId: number,
  mediumPosition: number,
  trackPosition: number,
  take: number,
) {
  return Prisma.sql`
    WITH page AS (
      SELECT medium_position, track_position, display_number, title,
        duration_ms, recording_id
      FROM release_track
      WHERE release_id = ${releaseId}
        AND (medium_position, track_position) > (${mediumPosition}, ${trackPosition})
      ORDER BY medium_position, track_position
      LIMIT ${take}
    )
    SELECT page.medium_position AS "mediumPosition",
      page.track_position AS "trackPosition",
      page.display_number AS "displayNumber", page.title, page.duration_ms AS "durationMs",
      recording.id AS "recordingId", recording.title AS "recordingTitle",
      recording.duration_ms AS "recordingDurationMs"
    FROM page JOIN recording ON recording.id = page.recording_id
    ORDER BY page.medium_position, page.track_position
  `;
}
