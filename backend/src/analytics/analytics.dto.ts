import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { CountsQuery, areaKinds, identifier } from '../map/map.dto.js';
import type { AreaKind } from '../map/map.dto.js';
import { PassportArtistTypes, PassportGenre } from '../map/passport.dto.js';

const rankingMetrics = ['artists', 'genres'] as const;
export const rankingDefaultLimit = 20;
export const overviewGenreLimit = 20;
export const comparisonGenreLimit = 5;

export class RankingsQuery extends PickType(CountsQuery, [
  'kind',
  'parentKind',
  'parentId',
  'genreIds',
  'artistKinds',
]) {
  @ApiPropertyOptional({ enum: rankingMetrics, default: 'artists' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(rankingMetrics)
  metric?: (typeof rankingMetrics)[number];

  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 50,
    default: rankingDefaultLimit,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?:[1-9]|[1-4][0-9]|50)$/u)
  limit?: string;
}

export class CompareQuery extends PickType(CountsQuery, ['kind']) {
  @ApiProperty({
    type: [String],
    minItems: 2,
    maxItems: 5,
    uniqueItems: true,
    example: ['RUS', 'BRA'],
    description: 'Repeat ids for each original map ID at the requested level.',
  })
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) ? value : [value],
  )
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(5)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(512, { each: true })
  @Matches(identifier, { each: true })
  ids!: string[];
}

class NamedReference {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;
}

class GenreCoverage {
  @ApiProperty({ minimum: 0 })
  distinctGenreCount!: number;

  @ApiProperty({ minimum: 0 })
  taggedArtistCount!: number;

  @ApiProperty({
    minimum: 0,
    maximum: 1,
    description: 'Tagged artist count divided by artistCount.',
  })
  coverageRatio!: number;
}

class AnalyticsGenres extends GenreCoverage {
  @ApiProperty({ type: [PassportGenre], maxItems: overviewGenreLimit })
  items!: PassportGenre[];
}

class OverviewGeography {
  @ApiProperty({ minimum: 0 })
  withConfirmedGeography!: number;

  @ApiProperty({ minimum: 0 })
  withoutConfirmedGeography!: number;

  @ApiProperty({ minimum: 0 })
  countries!: number;

  @ApiProperty({ minimum: 0 })
  regions!: number;

  @ApiProperty({ minimum: 0 })
  cities!: number;
}

export class OverviewResponse {
  @ApiProperty({ minimum: 0 })
  artistCount!: number;

  @ApiProperty({ type: PassportArtistTypes, nullable: true })
  artistTypes!: PassportArtistTypes | null;

  @ApiProperty({ type: OverviewGeography, nullable: true })
  geography!: OverviewGeography | null;

  @ApiProperty({ type: AnalyticsGenres, nullable: true })
  genres!: AnalyticsGenres | null;
}

class RankingItem {
  @ApiProperty({ type: NamedReference })
  area!: NamedReference;

  @ApiProperty({ minimum: 1 })
  artistCount!: number;

  @ApiProperty({
    type: GenreCoverage,
    nullable: true,
    description: 'Calculated for the genres metric.',
  })
  genres!: GenreCoverage | null;
}

export class RankingsResponse {
  @ApiProperty({ enum: areaKinds })
  kind!: AreaKind;

  @ApiProperty({ enum: rankingMetrics })
  metric!: (typeof rankingMetrics)[number];

  @ApiProperty({ type: [RankingItem], maxItems: 50 })
  items!: RankingItem[];

  @ApiProperty()
  hasMore!: boolean;
}

class ArtistTypeShares {
  @ApiProperty({ minimum: 0, maximum: 1 })
  group!: number;

  @ApiProperty({ minimum: 0, maximum: 1 })
  person!: number;

  @ApiProperty({ minimum: 0, maximum: 1 })
  unknown!: number;
}

class ComparisonGenres extends GenreCoverage {
  @ApiProperty({ type: [PassportGenre], maxItems: comparisonGenreLimit })
  items!: PassportGenre[];
}

class GenrePoint {
  @ApiProperty({ type: Number, minimum: 0, nullable: true })
  artistCount!: number | null;

  @ApiProperty({ type: Number, minimum: 0, maximum: 1, nullable: true })
  artistShare!: number | null;
}

class ComparisonItem {
  @ApiProperty({ type: NamedReference })
  area!: NamedReference;

  @ApiProperty({ type: Number, minimum: 1, nullable: true })
  artistCount!: number | null;

  @ApiProperty({ type: PassportArtistTypes, nullable: true })
  artistTypes!: PassportArtistTypes | null;

  @ApiProperty({
    type: ArtistTypeShares,
    nullable: true,
    description: 'Each type count divided by artistCount.',
  })
  artistTypeShares!: ArtistTypeShares | null;

  @ApiProperty({ type: ComparisonGenres, nullable: true })
  genres!: ComparisonGenres | null;

  @ApiProperty({
    type: [GenrePoint],
    maxItems: 25,
    description:
      'One point per entry of the shared genreAxis, in the same order. Shares use artistCount of this territory.',
  })
  genreSeries!: GenrePoint[];
}

export class CompareResponse {
  @ApiProperty({ enum: areaKinds })
  kind!: AreaKind;

  @ApiProperty({ type: [NamedReference], maxItems: 25 })
  genreAxis!: NamedReference[];

  @ApiProperty({ type: [ComparisonItem], minItems: 2, maxItems: 5 })
  items!: ComparisonItem[];
}
