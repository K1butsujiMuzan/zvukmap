import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, Matches, ValidateIf } from 'class-validator';
import { ArtistRecording } from '../catalog/artist-music.dto.js';
import { AreaResponse } from './map.dto.js';

const playbackFilters = ['ANY', 'IN_APP'] as const;
export type TerritoryPlaybackFilter = (typeof playbackFilters)[number];

export class TerritoryRecordingsQuery {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 50,
    default: 20,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?:[1-9]|[1-4][0-9]|50)$/u)
  limit?: string;

  @ApiPropertyOptional({
    maxLength: 54,
    description: 'Opaque continuation cursor.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^[1-9][0-9]{0,9}\.[A-Za-z0-9_-]{43}$/u)
  cursor?: string;

  @ApiPropertyOptional({
    enum: playbackFilters,
    default: 'ANY',
    description:
      'ANY requires at least one publishable playback option, including EXTERNAL_LINK. IN_APP requires EMBED or PREVIEW and can still return an external link alongside it.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(playbackFilters)
  playback?: TerritoryPlaybackFilter;
}

export class TerritoryRecordingArtist {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  matchesArea!: boolean;
}

export class TerritoryRecording extends ArtistRecording {
  @ApiProperty({ type: [TerritoryRecordingArtist] })
  artists!: TerritoryRecordingArtist[];
}

export class TerritoryRecordingsResponse {
  @ApiProperty({ type: AreaResponse })
  area!: AreaResponse;

  @ApiProperty({ type: [TerritoryRecording] })
  items!: TerritoryRecording[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
