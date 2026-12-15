import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { pagination, positiveInt32 } from '../map/pagination.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  playbackKinds,
  type ArtistRecording,
  type ArtistRecordingsPage,
  type ArtistRelease,
  type ArtistReleaseGroup,
  type ArtistReleaseGroupsPage,
  type ArtistReleasesPage,
  type ArtistReleasesQuery,
  type ArtistReleaseTrack,
  type ArtistReleaseTracksPage,
  type MusicPageQuery,
  type Playback,
  type PlaybackKind,
} from './artist-music.dto.js';
import {
  artistRecordings,
  artistReleaseGroups,
  artistReleases,
  artistReleaseTracks,
} from './artist-music.sql.js';
import { artistTrackPagination } from './artist-track-pagination.js';
import { isPublicHttps } from './public-resource.js';

type Tx = Prisma.TransactionClient;
type GroupRow = Omit<ArtistReleaseGroup, 'id'> & { id: number };
type ReleaseRow = Omit<ArtistRelease, 'id' | 'releaseGroupId'> & {
  id: number;
  releaseGroupId: number | null;
};
type RecordingRow = Omit<ArtistRecording, 'id' | 'playback'> & { id: number };
type TrackRow = Omit<ArtistReleaseTrack, 'recording'> & {
  recordingId: number;
  recordingTitle: string;
  recordingDurationMs: number | null;
};

const publicPlaybackKinds: ReadonlySet<string> = new Set(playbackKinds);

function isPlaybackKind(kind: string): kind is PlaybackKind {
  return publicPlaybackKinds.has(kind);
}

async function loadPlayback(tx: Tx, recordingIds: number[]) {
  const result = new Map<number, Playback[]>();
  if (!recordingIds.length) return result;
  const now = new Date();
  const rows = await tx.recordingPlayback.findMany({
    where: {
      recordingId: { in: [...new Set(recordingIds)] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: {
      recordingId: true,
      platform: true,
      kind: true,
      uri: true,
      expiresAt: true,
      rightsRef: true,
      sourceCode: true,
    },
    orderBy: [
      { recordingId: 'asc' },
      { platform: 'asc' },
      { kind: 'asc' },
      { uri: 'asc' },
      { sourceCode: 'asc' },
    ],
  });
  for (const { recordingId, expiresAt, rightsRef, kind, ...option } of rows) {
    if (
      !isPlaybackKind(kind) ||
      !isPublicHttps(option.uri) ||
      (kind !== 'EXTERNAL_LINK' && !rightsRef?.trim())
    )
      continue;
    const options = result.get(recordingId) ?? [];
    options.push({
      ...option,
      kind,
      expiresAt: expiresAt?.toISOString() ?? null,
    });
    result.set(recordingId, options);
  }
  return result;
}

function musicIdPage(query: MusicPageQuery, ...scope: unknown[]) {
  return pagination(
    { cursor: query.cursor, limit: query.limit ?? '50' },
    'artist-music',
    ...scope,
  );
}

@Injectable()
export class ArtistMusicService {
  constructor(private readonly prisma: PrismaService) {}

  private forArtist<T>(
    artistId: number,
    read: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        const artist = await tx.artist.findUnique({
          where: { id: artistId },
          select: { id: true },
        });
        if (!artist) throw new NotFoundException('Artist not found');
        return read(tx);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  releaseGroups(
    artistId: string,
    query: MusicPageQuery,
  ): Promise<ArtistReleaseGroupsPage> {
    const id = positiveInt32(artistId);
    const page = musicIdPage(query, 'groups', id);
    return this.forArtist(id, async (tx) => {
      const rows = await tx.$queryRaw<GroupRow[]>(
        artistReleaseGroups(id, page.after, page.take),
      );
      const { items, nextCursor } = page.finish(rows);
      return {
        nextCursor,
        items: items.map((item) => ({ ...item, id: String(item.id) })),
      };
    });
  }

  releases(
    artistId: string,
    query: ArtistReleasesQuery,
  ): Promise<ArtistReleasesPage> {
    const id = positiveInt32(artistId);
    const groupId =
      query.releaseGroupId === undefined
        ? null
        : positiveInt32(query.releaseGroupId);
    const page = musicIdPage(query, 'releases', id, groupId);
    return this.forArtist(id, async (tx) => {
      const rows = await tx.$queryRaw<ReleaseRow[]>(
        artistReleases(id, groupId, page.after, page.take),
      );
      const { items, nextCursor } = page.finish(rows);
      return {
        nextCursor,
        items: items.map((item) => ({
          ...item,
          id: String(item.id),
          releaseGroupId:
            item.releaseGroupId === null ? null : String(item.releaseGroupId),
        })),
      };
    });
  }

  recordings(
    artistId: string,
    query: MusicPageQuery,
  ): Promise<ArtistRecordingsPage> {
    const id = positiveInt32(artistId);
    const page = musicIdPage(query, 'recordings', id);
    return this.forArtist(id, async (tx) => {
      const rows = await tx.$queryRaw<RecordingRow[]>(
        artistRecordings(id, page.after, page.take),
      );
      const { items, nextCursor } = page.finish(rows);
      const playback = await loadPlayback(
        tx,
        items.map((item) => item.id),
      );
      return {
        nextCursor,
        items: items.map((item) => ({
          ...item,
          id: String(item.id),
          playback: playback.get(item.id) ?? [],
        })),
      };
    });
  }

  releaseTracks(
    artistId: string,
    releaseId: string,
    query: MusicPageQuery,
  ): Promise<ArtistReleaseTracksPage> {
    const id = positiveInt32(artistId);
    const editionId = positiveInt32(releaseId);
    const page = artistTrackPagination(query, id, editionId);
    return this.forArtist(id, async (tx) => {
      const edition = await tx.release.findFirst({
        where: {
          id: editionId,
          OR: [
            { releaseArtists: { some: { artistId: id } } },
            {
              releaseTracks: {
                some: {
                  recording: { recordingArtists: { some: { artistId: id } } },
                },
              },
            },
          ],
        },
        select: { id: true },
      });
      if (!edition) throw new NotFoundException('Artist release not found');
      const rows = await tx.$queryRaw<TrackRow[]>(
        artistReleaseTracks(
          editionId,
          page.mediumPosition,
          page.trackPosition,
          page.take,
        ),
      );
      const { items, nextCursor } = page.finish(rows);
      const playback = await loadPlayback(
        tx,
        items.map((item) => item.recordingId),
      );
      return {
        nextCursor,
        items: items.map(
          ({ recordingId, recordingTitle, recordingDurationMs, ...track }) => ({
            ...track,
            recording: {
              id: String(recordingId),
              title: recordingTitle,
              durationMs: recordingDurationMs,
              playback: playback.get(recordingId) ?? [],
            },
          }),
        ),
      };
    });
  }
}
