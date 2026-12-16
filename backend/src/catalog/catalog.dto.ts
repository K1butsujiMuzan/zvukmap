import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Matches, MaxLength, ValidateIf, IsIn } from 'class-validator';
import {
  AreaReference,
  CountsQuery,
  artistKinds,
  linkKinds,
} from '../map/map.dto.js';
import type { ArtistKind, LinkKind } from '../map/map.dto.js';

const identifier = /^(?=.*\S)\P{Cc}+$/u;
export const metricValue = /^(?:0|[1-9][0-9]{0,17})(?:\.[0-9]{1,6})?$/u;
export const catalogSorts = ['name', 'popularity'] as const;
export type CatalogSort = (typeof catalogSorts)[number];

export class CatalogQuery extends PickType(CountsQuery, [
  'genreIds',
  'artistKinds',
]) {
  @ApiPropertyOptional({ minLength: 1, maxLength: 128 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(128)
  @Matches(identifier)
  q?: string;

  @ApiPropertyOptional({ maxLength: 512, example: 'RUS' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(512)
  @Matches(identifier)
  countryCode?: string;

  @ApiPropertyOptional({ maxLength: 512, example: 'RU-MOW' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(512)
  @Matches(identifier)
  regionId?: string;

  @ApiPropertyOptional({ maxLength: 512, example: '1159151585' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(512)
  @Matches(identifier)
  cityId?: string;

  @ApiPropertyOptional({ enum: catalogSorts, default: 'name' })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(catalogSorts)
  sort?: CatalogSort;

  @ApiPropertyOptional({ maxLength: 128 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(128)
  @Matches(identifier)
  sourceCode?: string;

  @ApiPropertyOptional({ maxLength: 128 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(128)
  @Matches(identifier)
  platform?: string;

  @ApiPropertyOptional({ maxLength: 128 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(128)
  @Matches(identifier)
  metricCode?: string;

  @ApiPropertyOptional({
    type: String,
    pattern: metricValue.source,
    example: '0',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(metricValue)
  minPopularity?: string;

  @ApiPropertyOptional({ type: Number, minimum: 1, maximum: 100, default: 50 })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(/^(?:[1-9][0-9]?|100)$/u)
  limit?: string;

  @ApiPropertyOptional({
    maxLength: 1500,
    description: 'Opaque continuation cursor.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(1500)
  @Matches(/^[1-9][0-9]{0,9}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u)
  cursor?: string;
}

export class CatalogGenre {
  @ApiProperty({ example: 'rock' })
  id!: string;

  @ApiProperty()
  name!: string;
}

class CatalogArea extends AreaReference {
  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  countryCode!: string | null;

  @ApiProperty({ type: String, nullable: true })
  regionId!: string | null;
}

class CatalogGeography {
  @ApiProperty({ enum: linkKinds })
  type!: LinkKind;

  @ApiProperty({ type: CatalogArea })
  area!: CatalogArea;
}

class CatalogPopularity {
  @ApiProperty()
  sourceCode!: string;

  @ApiProperty()
  platform!: string;

  @ApiProperty()
  metricCode!: string;

  @ApiProperty({ pattern: metricValue.source, example: '12.345678' })
  value!: string;

  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  measuredAt!: string | null;

  @ApiProperty({ format: 'date-time' })
  observedAt!: string;
}

export class ImageAttribution {
  @ApiProperty() author!: string;
  @ApiProperty({ format: 'uri' }) filePageUrl!: string;
  @ApiProperty() licenseName!: string;
  @ApiProperty({ format: 'uri' }) licenseUrl!: string;
  @ApiProperty() attributionText!: string;
}

export const attributionOptions = {
  type: ImageAttribution,
  nullable: true,
  description:
    'При показе фотографии frontend обязан отображать атрибуцию, автора, ссылку на файл и лицензию со ссылкой. Текст выводить без HTML.',
} as const;

export class CatalogArtist {
  @ApiProperty({ example: '123' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: artistKinds, nullable: true })
  kind!: ArtistKind | null;

  @ApiProperty({ type: String, format: 'uri', nullable: true })
  imageUrl!: string | null;
  @ApiProperty(attributionOptions) imageAttribution!: ImageAttribution | null;

  @ApiProperty({ type: [CatalogGenre] })
  genres!: CatalogGenre[];

  @ApiProperty({ type: [CatalogGeography] })
  geography!: CatalogGeography[];

  @ApiProperty({ type: [CatalogPopularity] })
  popularity!: CatalogPopularity[];
}

export class CatalogResponse {
  @ApiProperty({ type: [CatalogArtist] })
  items!: CatalogArtist[];

  @ApiProperty({ type: String, nullable: true })
  nextCursor!: string | null;
}
