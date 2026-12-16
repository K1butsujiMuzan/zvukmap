import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Matches, ValidateIf } from 'class-validator';
import { ArtistReference, localId, localIdSchema } from '../map/map.dto.js';

export class MusicPageQuery {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 100,
    default: 50,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?:[1-9][0-9]?|100)$/u)
  limit?: string;

  @ApiPropertyOptional({
    maxLength: 65,
    description:
      'Opaque nextCursor for the same artist, collection and filters.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^[1-9][0-9]{0,9}\.(?:(?:0|[1-9][0-9]{0,9})\.)?[A-Za-z0-9_-]{43}$/u)
  cursor?: string;
}

export class ArtistReleasesQuery extends MusicPageQuery {
  @ApiPropertyOptional({ ...localIdSchema, example: '42' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(localId)
  releaseGroupId?: string;
}

export class ArtistReleaseReference extends ArtistReference {
  @ApiProperty(localIdSchema)
  @Matches(localId)
  releaseId!: string;
}

const associationTypes = [
  'RELEASE_GROUP_CREDIT',
  'RELEASE_CREDIT',
  'RECORDING_CREDIT',
] as const;
export type AssociationType = (typeof associationTypes)[number];

const releaseGroupKinds = ['ALBUM', 'EP', 'SINGLE', 'OTHER'] as const;
export type ReleaseGroupKind = (typeof releaseGroupKinds)[number];

export class AlbumCoverDto {
  @ApiProperty({ format: 'uri' })
  imageUrl!: string;

  @ApiProperty({ enum: ['cover_art_archive'] })
  source!: 'cover_art_archive';

  @ApiProperty({ format: 'uuid' })
  releaseMbid!: string;

  @ApiProperty({ format: 'uri' })
  sourceUrl!: string;
}

export class ArtistReleaseGroup {
  @ApiProperty({ type: AlbumCoverDto, nullable: true })
  cover!: AlbumCoverDto | null;

  @ApiProperty(localIdSchema)
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ enum: releaseGroupKinds, nullable: true })
  kind!: ReleaseGroupKind | null;

  @ApiProperty({ type: 'integer', nullable: true, minimum: 1, maximum: 9999 })
  firstReleaseYear!: number | null;

  @ApiProperty({ enum: associationTypes, isArray: true })
  associationTypes!: AssociationType[];
}

export class ArtistRelease {
  @ApiProperty(localIdSchema)
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: 'integer', nullable: true })
  releaseYear!: number | null;

  @ApiProperty({ ...localIdSchema, nullable: true })
  releaseGroupId!: string | null;

  @ApiProperty({ enum: associationTypes, isArray: true })
  associationTypes!: AssociationType[];
}

export const playbackKinds = ['EMBED', 'PREVIEW', 'EXTERNAL_LINK'] as const;
export type PlaybackKind = (typeof playbackKinds)[number];

export class Playback {
  @ApiProperty()
  platform!: string;

  @ApiProperty({
    enum: playbackKinds,
    description:
      'EMBED is an approved embedded player, PREVIEW is an approved audio preview, and EXTERNAL_LINK opens the provider. An empty playback array means no publishable option.',
  })
  kind!: PlaybackKind;

  @ApiProperty({ format: 'uri' })
  uri!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  expiresAt!: string | null;

  @ApiProperty()
  sourceCode!: string;
}

export class ArtistRecording {
  @ApiProperty(localIdSchema)
  id!: string;

  @ApiProperty()
  title!: string;

  @ApiProperty({ type: 'integer', nullable: true })
  durationMs!: number | null;

  @ApiProperty({ type: [Playback] })
  playback!: Playback[];
}

export class ArtistReleaseTrack {
  @ApiProperty({ type: 'integer', minimum: 1 })
  mediumPosition!: number;

  @ApiProperty({ type: 'integer', minimum: 0 })
  trackPosition!: number;

  @ApiProperty({ type: String, nullable: true })
  displayNumber!: string | null;

  @ApiProperty({ type: String, nullable: true })
  title!: string | null;

  @ApiProperty({ type: 'integer', nullable: true })
  durationMs!: number | null;

  @ApiProperty({ type: ArtistRecording })
  recording!: ArtistRecording;
}

class MusicPage {
  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}

export class ArtistReleaseGroupsPage extends MusicPage {
  @ApiProperty({ type: [ArtistReleaseGroup] })
  items!: ArtistReleaseGroup[];
}

export class ArtistReleasesPage extends MusicPage {
  @ApiProperty({ type: [ArtistRelease] })
  items!: ArtistRelease[];
}

export class ArtistRecordingsPage extends MusicPage {
  @ApiProperty({ type: [ArtistRecording] })
  items!: ArtistRecording[];
}

export class ArtistReleaseTracksPage extends MusicPage {
  @ApiProperty({ type: [ArtistReleaseTrack] })
  items!: ArtistReleaseTrack[];
}
