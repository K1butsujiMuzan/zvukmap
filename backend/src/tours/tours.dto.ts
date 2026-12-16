import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsByteLength,
  IsString,
  Matches,
  ValidateIf,
} from 'class-validator';
import {
  CatalogArtist,
  CatalogGenre,
  CatalogQuery,
  PublicArtistLinkDto,
  totalCountProperty,
} from '../catalog/catalog.dto.js';
import { identifier } from '../map/map.dto.js';
import { PassportResponse } from '../map/passport.dto.js';

export const tourStopLimit = 10;
export const partnerGenreLimit = 20;
export const partnerLinkLimit = 5;
export const partnerPageDefault = 20;

export const primaryCityLinks = ['ASSOCIATED_AREA', 'BASED_IN'] as const;
export const additionalCityLinks = ['BIRTH', 'FORMATION'] as const;
export const partnerCityLinks = [
  ...primaryCityLinks,
  ...additionalCityLinks,
] as const;
export const partnerResourceKinds = [
  'CONTACT',
  'OFFICIAL_SITE',
  'SOCIAL',
] as const;

export class TourPreviewRequest {
  @ApiProperty({
    type: 'array',
    items: { type: 'string', maxLength: 512 },
    minItems: 1,
    maxItems: tourStopLimit,
    example: ['1159151585', '2158179'],
    description:
      'Original city map IDs in visit order, up to 512 UTF-8 bytes each. Repeat an ID to revisit a city.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(tourStopLimit)
  @IsString({ each: true })
  @IsByteLength(1, 512, { each: true })
  @Matches(identifier, { each: true })
  cityIds!: string[];
}

class TourStop extends PickType(PassportResponse, [
  'area',
  'artistCount',
  'artistTypes',
  'genres',
]) {}

export class TourPreviewResponse {
  @ApiProperty({
    enum: ['ordered-stops'],
    description: 'Schematic map points in visit order.',
  })
  geometryType!: 'ordered-stops';

  @ApiProperty({ type: [TourStop], minItems: 1, maxItems: tourStopLimit })
  stops!: TourStop[];
}

export class TourCitiesNotFound {
  @ApiProperty({ example: 404 })
  statusCode!: number;

  @ApiProperty({ example: 'City not found' })
  message!: string;

  @ApiProperty({ example: 'Not Found' })
  error!: string;

  @ApiProperty({ type: [String], maxItems: tourStopLimit })
  cityIds!: string[];
}

export class PartnerCityParams {
  @ApiProperty({
    maxLength: 512,
    example: '1159151585',
    description:
      'Original city map ID. The server also enforces a limit of 512 UTF-8 bytes.',
  })
  @IsString()
  @IsByteLength(1, 512)
  @Matches(identifier)
  id!: string;
}

export class PartnerQuery extends PickType(CatalogQuery, [
  'q',
  'genreIds',
  'artistKinds',
  'cursor',
  'hasContacts',
  'includeTotal',
]) {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 50,
    default: partnerPageDefault,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?:[1-9]|[1-4][0-9]|50)$/u)
  limit?: string;
}

class PartnerLink extends PublicArtistLinkDto {
  @ApiProperty({ enum: partnerResourceKinds })
  kind!: (typeof partnerResourceKinds)[number];
}

export class TourPartner extends PickType(CatalogArtist, [
  'id',
  'name',
  'kind',
]) {
  @ApiProperty({ enum: ['primary', 'additional'] })
  cityMatch!: 'primary' | 'additional';

  @ApiProperty({
    enum: partnerCityLinks,
    isArray: true,
    minItems: 1,
    maxItems: partnerCityLinks.length,
  })
  cityLinkTypes!: (typeof partnerCityLinks)[number][];

  @ApiProperty({ type: [CatalogGenre], maxItems: partnerGenreLimit })
  genres!: CatalogGenre[];

  @ApiProperty({
    type: [PartnerLink],
    maxItems: partnerLinkLimit * partnerResourceKinds.length,
    description:
      'Up to five public links per kind. CONTACT contains public professional contacts. Empty if none are available.',
  })
  links!: PartnerLink[];
}

export class TourPartnersResponse {
  @ApiProperty({ type: [TourPartner], maxItems: 50 })
  items!: TourPartner[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null on the last page or an empty result.',
  })
  nextCursor!: string | null;

  @ApiPropertyOptional(totalCountProperty)
  totalCount?: number;
}
