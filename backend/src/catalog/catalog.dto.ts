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
const booleanParameters = ['true', 'false'] as const;
type BooleanParameter = (typeof booleanParameters)[number];

export const presenceDescription =
  'Use true to require presence, false to require absence, or omit to skip this filter.';

export const cursorDescription =
  'Opaque nextCursor from a previous page. Keep all filters and ordering fixed. limit and includeTotal may change. The catalog can change between requests.';

export class CatalogQuery extends PickType(CountsQuery, [
  'genreIds',
  'artistKinds',
]) {
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 128,
    description:
      'Case-insensitive literal substring of a name or alias. A whitespace-only value is invalid.',
  })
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

  @ApiPropertyOptional({
    enum: catalogSorts,
    description:
      'Omit for the catalog priority order once its initial calculation is activated. Search relevance comes first when q is present. After historical ranking is activated, confirmed pre-1950 profiles follow other profiles within each geographic tier. Before the initial calculation is activated the default is name.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(catalogSorts)
  sort?: CatalogSort;

  @ApiPropertyOptional({
    maxLength: 128,
    description:
      'Required together with platform and metricCode when sorting by popularity or specifying minPopularity.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(128)
  @Matches(identifier)
  sourceCode?: string;

  @ApiPropertyOptional({
    maxLength: 128,
    description:
      'Popularity metric platform. Supply with sourceCode and metricCode.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(128)
  @Matches(identifier)
  platform?: string;

  @ApiPropertyOptional({
    maxLength: 128,
    description:
      'Popularity metric code. The provider, platform and metric must have local observations.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(128)
  @Matches(identifier)
  metricCode?: string;

  @ApiPropertyOptional({
    type: String,
    pattern: metricValue.source,
    example: '0',
    description:
      'Inclusive minimum. Requires sourceCode, platform and metricCode. Artists with unknown values are excluded.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @Matches(metricValue)
  minPopularity?: string;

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
    maxLength: 1500,
    description: cursorDescription,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @MaxLength(1500)
  @Matches(/^[1-9][0-9]{0,9}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/u)
  cursor?: string;

  @ApiPropertyOptional({
    type: Boolean,
    example: true,
    description: `Direct recording credit. ${presenceDescription}`,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(booleanParameters)
  hasRecordings?: BooleanParameter;

  @ApiPropertyOptional({
    type: Boolean,
    example: true,
    description: `Public MUSIC_LINK on the artist. ${presenceDescription}`,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(booleanParameters)
  hasMusicLinks?: BooleanParameter;

  @ApiPropertyOptional({
    type: Boolean,
    example: true,
    description: `Public SOCIAL link on the artist. ${presenceDescription}`,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(booleanParameters)
  hasSocialLinks?: BooleanParameter;

  @ApiPropertyOptional({
    type: Boolean,
    example: true,
    description: `Public professional CONTACT on the artist. ${presenceDescription}`,
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(booleanParameters)
  hasContacts?: BooleanParameter;

  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description:
      'Set true to return the exact total after all filters and before cursor and limit. Omit or set false to skip counting.',
  })
  @ValidateIf((_, value: unknown) => value !== undefined)
  @IsIn(booleanParameters)
  includeTotal?: BooleanParameter;
}

export class PublicArtistLinkDto {
  @ApiProperty({ format: 'uri', maxLength: 2048 })
  uri!: string;

  @ApiProperty({ type: String, nullable: true, maxLength: 256 })
  label!: string | null;

  @ApiProperty()
  sourceCode!: string;
}

export const catalogLinkKinds = ['MUSIC_LINK', 'SOCIAL'] as const;
export const catalogLinkLimit = 5;

class CatalogLink extends PublicArtistLinkDto {
  @ApiProperty({ enum: catalogLinkKinds })
  kind!: (typeof catalogLinkKinds)[number];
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
    'Для опубликованного фото покажите автора, текст атрибуции, ссылку на файл и название лицензии со ссылкой. Рендерите текст без HTML. Null означает отсутствие полной атрибуции, в том числе у старых фото.',
} as const;

export class CatalogArtist {
  @ApiProperty({ example: '123' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: [...artistKinds, null], nullable: true })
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

export class CatalogListArtist extends CatalogArtist {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Source-provided clarification of the artist name, if known.',
    example: 'King of Pop',
  })
  disambiguation!: string | null;

  @ApiProperty({
    type: [CatalogLink],
    maxItems: catalogLinkLimit * catalogLinkKinds.length,
    description:
      'Up to five public links per kind. Deduplicated by kind and URI, ordered by kind and URI. Empty if none are available.',
  })
  links!: CatalogLink[];
}

export const totalCountProperty = {
  type: 'integer',
  minimum: 0,
  example: 42,
  description:
    'Exact number of distinct matches before pagination. Present only with includeTotal=true.',
} as const;

export class CatalogResponse {
  @ApiProperty({ type: [CatalogListArtist], maxItems: 100 })
  items!: CatalogListArtist[];

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Null on the last page or an empty result.',
  })
  nextCursor!: string | null;

  @ApiPropertyOptional(totalCountProperty)
  totalCount?: number;
}
