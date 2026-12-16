import { applyDecorators } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export const areaKinds = ['country', 'region', 'city'] as const;
export type AreaKind = (typeof areaKinds)[number];
const parentKinds = ['country', 'region'] as const;
export const artistKinds = ['PERSON', 'GROUP'] as const;
export type ArtistKind = (typeof artistKinds)[number];
export const linkKinds = [
  'ASSOCIATED_AREA',
  'BIRTH',
  'FORMATION',
  'BASED_IN',
  'DEATH',
  'DISSOLUTION',
  'OTHER',
] as const;
export type LinkKind = (typeof linkKinds)[number];

export const identifier = /^(?=.*\S)\P{Cc}+$/u;

export function GenreCodesQuery(description: string) {
  return applyDecorators(
    ApiPropertyOptional({
      type: 'array',
      items: { type: 'string', maxLength: 512 },
      maxItems: 20,
      description,
    }),
    ValidateIf((_, value: unknown) => value !== undefined),
    Transform(({ value }: { value: unknown }) =>
      Array.isArray(value) ? value : [value],
    ),
    IsArray(),
    ArrayMaxSize(20),
    IsString({ each: true }),
    MaxLength(512, { each: true }),
    Matches(identifier, { each: true }),
  );
}

export class PageQuery {
  @ApiPropertyOptional({
    type: Number,
    minimum: 1,
    maximum: 1000,
    default: 250,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?:[1-9][0-9]{0,2}|1000)$/u)
  limit?: string;

  @ApiPropertyOptional({ maxLength: 64 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^[1-9][0-9]{0,9}\.[A-Za-z0-9_-]{43}$/u)
  cursor?: string;
}

export class AreasQuery extends PageQuery {
  @ApiProperty({ enum: areaKinds })
  @IsIn(areaKinds)
  kind!: AreaKind;
}

export class AreaReference {
  @ApiProperty({ enum: areaKinds })
  @IsIn(areaKinds)
  kind!: AreaKind;

  @ApiProperty({ maxLength: 512, example: 'RUS' })
  @IsString()
  @MaxLength(512)
  @Matches(identifier)
  id!: string;
}

export class ArtistReference {
  @ApiProperty({ example: '123' })
  @Matches(/^[1-9][0-9]{0,9}$/u)
  artistId!: string;
}

export class CountsQuery extends AreasQuery {
  @ApiPropertyOptional({
    enum: parentKinds,
    description:
      'Requires parentId. A country can contain regions or cities. A region can contain cities.',
  })
  @ValidateIf(
    (query: CountsQuery) =>
      query.parentId !== undefined || query.parentKind !== undefined,
  )
  @IsIn(parentKinds)
  parentKind?: (typeof parentKinds)[number];

  @ApiPropertyOptional({
    maxLength: 512,
    example: 'RUS',
    description: 'Original map ID at parentKind. Requires parentKind.',
  })
  @ValidateIf(
    (query: CountsQuery) =>
      query.parentId !== undefined || query.parentKind !== undefined,
  )
  @IsString()
  @MaxLength(512)
  @Matches(identifier)
  parentId?: string;

  @GenreCodesQuery(
    'Repeat genreIds for canonical codes from /api/genres. Any listed genre can match. Combined with artistKinds using AND.',
  )
  genreIds?: string[];

  @ApiPropertyOptional({
    enum: artistKinds,
    isArray: true,
    maxItems: 2,
    description:
      'Repeat artistKinds for alternatives. Artists of unknown type are included only when this filter is omitted.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) ? value : [value],
  )
  @IsArray()
  @ArrayMaxSize(2)
  @IsIn(artistKinds, { each: true })
  artistKinds?: ArtistKind[];
}

export class AreaResponse extends AreaReference {
  @ApiProperty()
  name!: string;

  @ApiProperty()
  countryCode!: string;

  @ApiPropertyOptional()
  regionId?: string;

  @ApiProperty({ type: () => AreaReference, nullable: true })
  parent!: AreaReference | null;

  @ApiProperty({
    type: [Number],
    minItems: 2,
    maxItems: 2,
    nullable: true,
    example: [37.62, 55.75],
  })
  coordinates!: [number, number] | null;
}

class PageResponse {
  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}

export class AreasResponse extends PageResponse {
  @ApiProperty({ type: [AreaResponse] })
  items!: AreaResponse[];
}

class CountResponse extends AreaReference {
  @ApiProperty({
    type: Number,
    minimum: 0,
    nullable: true,
    description:
      'Known local count. Null indicates insufficient coverage for a zero.',
  })
  count!: number | null;
}

export class CountsResponse extends PageResponse {
  @ApiProperty({ type: [CountResponse] })
  items!: CountResponse[];
}

class LinkResponse {
  @ApiProperty({ enum: linkKinds })
  type!: LinkKind;

  @ApiProperty({ type: AreaResponse })
  area!: AreaResponse;
}

export class ArtistGeographyResponse {
  @ApiProperty()
  artistId!: string;

  @ApiProperty({ type: [LinkResponse] })
  links!: LinkResponse[];
}

class GenreResponse {
  @ApiProperty({ example: 'rock' })
  id!: string;

  @ApiProperty()
  name!: string;
}

export class GenresResponse extends PageResponse {
  @ApiProperty({ type: [GenreResponse] })
  items!: GenreResponse[];
}
