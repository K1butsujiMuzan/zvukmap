import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Matches, MaxLength, ValidateIf } from 'class-validator';
import {
  passportGenreLimit,
  passportPopularArtistLimit,
} from '../analytics/territory-passport.js';
import {
  AreaResponse,
  CountsQuery,
  artistKinds,
  identifier,
} from './map.dto.js';
import type { ArtistKind } from './map.dto.js';

export class PassportMetricDto {
  @ApiProperty({ maxLength: 128 })
  sourceCode!: string;

  @ApiProperty({ maxLength: 128 })
  platform!: string;

  @ApiProperty({ maxLength: 128 })
  metricCode!: string;
}

const hasMetric = (query: PassportQuery) =>
  query.sourceCode !== undefined ||
  query.platform !== undefined ||
  query.metricCode !== undefined;

export class PassportQuery {
  @ApiPropertyOptional({
    maxLength: 128,
    description: 'Requires platform and metricCode.',
  })
  @ValidateIf(hasMetric)
  @MaxLength(128)
  @Matches(identifier)
  sourceCode?: string;

  @ApiPropertyOptional({
    maxLength: 128,
    description: 'Requires sourceCode and metricCode.',
  })
  @ValidateIf(hasMetric)
  @MaxLength(128)
  @Matches(identifier)
  platform?: string;

  @ApiPropertyOptional({
    maxLength: 128,
    description: 'Requires sourceCode and platform.',
  })
  @ValidateIf(hasMetric)
  @MaxLength(128)
  @Matches(identifier)
  metricCode?: string;
}

export const passportChildrenDefaultLimit = 20;

export class PassportChildrenQuery extends PickType(CountsQuery, ['genreIds']) {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 50,
    default: passportChildrenDefaultLimit,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?:[1-9]|[1-4][0-9]|50)$/u)
  limit?: string;
}

export class PassportArtistTypes {
  @ApiProperty({ minimum: 0 })
  group!: number;

  @ApiProperty({ minimum: 0 })
  person!: number;

  @ApiProperty({ minimum: 0 })
  unknown!: number;
}

export class PassportGenre {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ minimum: 1 })
  artistCount!: number;
}

class PassportGenres {
  @ApiProperty({ minimum: 0 })
  distinctGenreCount!: number;

  @ApiProperty({ minimum: 0 })
  taggedArtistCount!: number;

  @ApiProperty({
    minimum: 0,
    maximum: 1,
    description:
      'Share of observed local artists with at least one confirmed canonical genre.',
  })
  coverageRatio!: number;

  @ApiProperty({ type: [PassportGenre], maxItems: passportGenreLimit })
  items!: PassportGenre[];

  @ApiProperty()
  hasMore!: boolean;
}

class PassportPopularArtist {
  @ApiProperty({ example: '123' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: artistKinds, nullable: true })
  kind!: ArtistKind | null;

  @ApiProperty({ description: 'Exact decimal value.' })
  value!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  measuredAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  observedAt!: string;
}

class PassportPopularArtists {
  @ApiProperty({ type: PassportMetricDto })
  metric!: PassportMetricDto;

  @ApiProperty({
    type: [PassportPopularArtist],
    maxItems: passportPopularArtistLimit,
  })
  items!: PassportPopularArtist[];
}

export class PassportResponse {
  @ApiProperty({ type: AreaResponse })
  area!: AreaResponse;

  @ApiProperty({ type: Number, minimum: 0, nullable: true })
  artistCount!: number | null;

  @ApiProperty({ type: PassportArtistTypes, nullable: true })
  artistTypes!: PassportArtistTypes | null;

  @ApiProperty({ type: PassportGenres, nullable: true })
  genres!: PassportGenres | null;

  @ApiProperty({ type: PassportPopularArtists, nullable: true })
  popularArtists!: PassportPopularArtists | null;
}

class PassportChild {
  @ApiProperty({ type: AreaResponse })
  area!: AreaResponse;

  @ApiProperty({ type: Number, minimum: 0, nullable: true })
  artistCount!: number | null;
}

export class PassportChildrenResponse {
  @ApiProperty({ minimum: 0 })
  childrenCount!: number;

  @ApiProperty({ type: [PassportChild], maxItems: 50 })
  items!: PassportChild[];

  @ApiProperty()
  hasMore!: boolean;
}
