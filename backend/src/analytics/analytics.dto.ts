import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PickType,
} from '@nestjs/swagger';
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
import {
  CountsQuery,
  GenreCodesQuery,
  areaKinds,
  identifier,
} from '../map/map.dto.js';
import type { AreaKind } from '../map/map.dto.js';
import { PassportArtistTypes, PassportGenre } from '../map/passport.dto.js';

const rankingMetrics = ['artists', 'genres'] as const;
export const rankingDefaultLimit = 20;
export const overviewGenreLimit = 20;
export const comparisonGenreLimit = 5;

export class OverviewQuery extends PickType(CountsQuery, [
  'genreIds',
  'artistKinds',
]) {
  @ApiPropertyOptional({
    enum: areaKinds,
    description: 'Requires areaId. Omit both fields for the worldwide slice.',
  })
  @ValidateIf((query: OverviewQuery) => hasOverviewArea(query))
  @IsIn(areaKinds)
  areaKind?: AreaKind;

  @ApiPropertyOptional({
    maxLength: 512,
    example: 'RUS',
    description: 'Original map ID at areaKind. Requires areaKind.',
  })
  @ValidateIf((query: OverviewQuery) => hasOverviewArea(query))
  @IsString()
  @MaxLength(512)
  @Matches(identifier)
  areaId?: string;

  @GenreCodesQuery(
    'Repeat summaryGenreIds for canonical codes from /api/genres. Replaces the default top 20 rows, including requested genres outside the top 20. Does not filter artists or change the share denominator.',
  )
  summaryGenreIds?: string[];

  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description:
      'Set to true to include cityCount and regionCount in genre rows.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(['true', 'false'])
  includeGenreGeography?: 'true' | 'false';
}

function hasOverviewArea({ areaId, areaKind }: OverviewQuery): boolean {
  return areaId !== undefined || areaKind !== undefined;
}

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
    type: 'integer',
    minimum: 1,
    maximum: 50,
    default: rankingDefaultLimit,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?:[1-9]|[1-4][0-9]|50)$/u)
  limit?: string;
}

export class CompareQuery extends PickType(CountsQuery, [
  'kind',
  'genreIds',
  'artistKinds',
]) {
  @ApiProperty({
    type: 'array',
    items: { type: 'string', maxLength: 512 },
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

class OverviewGenre extends OmitType(PassportGenre, ['artistCount']) {
  @ApiProperty({
    minimum: 0,
    description:
      'Unique observed artists with this canonical genre in the slice.',
  })
  artistCount!: number;

  @ApiProperty({
    minimum: 0,
    maximum: 1,
    description:
      'Share of all unique artists in the slice. Genres can overlap.',
  })
  artistShare!: number;

  @ApiPropertyOptional({
    minimum: 0,
    description:
      'Unique confirmed cities in the slice. Included only with includeGenreGeography=true.',
  })
  cityCount?: number;

  @ApiPropertyOptional({
    minimum: 0,
    description:
      'Unique confirmed regions in the slice, including regions of observed cities. Included only with includeGenreGeography=true.',
  })
  regionCount?: number;
}

class AnalyticsGenres extends GenreCoverage {
  @ApiProperty({ type: [OverviewGenre], maxItems: overviewGenreLimit })
  items!: OverviewGenre[];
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
  @ApiProperty({
    type: Number,
    minimum: 0,
    nullable: true,
    description:
      'Null for an empty territorial slice with unknown coverage. Zero for an exact empty worldwide slice.',
  })
  artistCount!: number | null;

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
  @ApiProperty({
    type: Number,
    minimum: 0,
    nullable: true,
    description:
      'Null if the territorial slice is empty. Zero if this genre is unobserved in a nonempty slice.',
  })
  artistCount!: number | null;

  @ApiProperty({ type: Number, minimum: 0, maximum: 1, nullable: true })
  artistShare!: number | null;
}

class ComparisonItem {
  @ApiProperty({ type: NamedReference })
  area!: NamedReference;

  @ApiProperty({
    type: Number,
    minimum: 1,
    nullable: true,
    description:
      'Unique observed artists after filters. Null if the territorial slice is empty.',
  })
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
