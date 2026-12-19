import { ApiProperty, PickType, OmitType } from '@nestjs/swagger';
import {
  CatalogArtist,
  ImageAttribution,
  attributionOptions,
} from './catalog.dto.js';

export const linkResourceKinds = [
  'OFFICIAL_SITE',
  'SOCIAL',
  'MUSIC_LINK',
  'CONTACT',
] as const;
export type LinkResourceKind = (typeof linkResourceKinds)[number];

export class RelatedArtist extends PickType(CatalogArtist, [
  'id',
  'name',
  'kind',
]) {}

class ArtistAlias {
  @ApiProperty()
  name!: string;

  @ApiProperty({ type: String, nullable: true })
  locale!: string | null;
}

class ArtistResource {
  @ApiProperty({ format: 'uri' })
  uri!: string;

  @ApiProperty({ type: String, nullable: true })
  label!: string | null;

  @ApiProperty()
  sourceCode!: string;
}

class ArtistImage extends ArtistResource {
  @ApiProperty()
  rightsRef!: string;
  @ApiProperty(attributionOptions) attribution!: ImageAttribution | null;
}

class ArtistLink extends ArtistResource {
  @ApiProperty({ enum: linkResourceKinds })
  kind!: LinkResourceKind;
}

export class ArtistDetail extends OmitType(CatalogArtist, [
  'imageUrl',
  'imageAttribution',
]) {
  @ApiProperty({ type: [ArtistAlias] })
  aliases!: ArtistAlias[];

  @ApiProperty({ type: 'integer', nullable: true })
  birthYear!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  deathYear!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  activeFromYear!: number | null;

  @ApiProperty({ type: 'integer', nullable: true })
  activeToYear!: number | null;

  @ApiProperty({ type: [ArtistImage] })
  images!: ArtistImage[];

  @ApiProperty({
    type: [RelatedArtist],
    description: 'Confirmed participation, including historical relationships.',
  })
  members!: RelatedArtist[];

  @ApiProperty({ type: [RelatedArtist] })
  groups!: RelatedArtist[];

  @ApiProperty({ type: [ArtistLink] })
  links!: ArtistLink[];
}
