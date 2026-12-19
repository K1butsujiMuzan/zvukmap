import type {
  AliasDto,
  AreaDto,
  AreaReferenceDto,
  ArtistDto,
  GenreDto,
  LifeSpanDto,
  RelationDto,
} from './dto.js';

function text(value: string | null | undefined) {
  return value?.trim() || null;
}

function normalizeAlias(alias: AliasDto) {
  return {
    name: alias.name,
    sortName: text(alias['sort-name']),
    locale: text(alias.locale),
    type: text(alias.type),
    primary: alias.primary ?? null,
  };
}

function normalizeLifeSpan(lifeSpan: LifeSpanDto) {
  return {
    begin: text(lifeSpan.begin),
    end: text(lifeSpan.end),
    ended: lifeSpan.ended ?? null,
  };
}

function normalizeAreaReference(area: AreaReferenceDto) {
  return {
    mbid: area.id ?? null,
    name: text(area.name),
    type: text(area.type),
    disambiguation: text(area.disambiguation),
    iso3166Alpha2: area['iso-3166-1-codes'] ?? null,
    iso3166Subdivisions: area['iso-3166-2-codes'] ?? null,
    iso3166FormerCountries: area['iso-3166-3-codes'] ?? null,
  };
}

function normalizeRelation(relation: RelationDto) {
  return {
    type: text(relation.type),
    typeMbid: relation['type-id'] ?? null,
    targetType: text(relation['target-type']),
    direction: text(relation.direction),
    ...normalizeLifeSpan(relation),
    attributes: relation.attributes ?? null,
    attributeMbids: relation['attribute-ids'] ?? null,
    attributeValues: relation['attribute-values'] ?? null,
    sourceCredit: text(relation['source-credit']),
    targetCredit: text(relation['target-credit']),
    artist: relation.artist
      ? {
          mbid: relation.artist.id ?? null,
          name: text(relation.artist.name),
          type: text(relation.artist.type),
        }
      : null,
    area: relation.area ? normalizeAreaReference(relation.area) : null,
    url: relation.url
      ? {
          mbid: relation.url.id ?? null,
          resource: relation.url.resource ?? null,
        }
      : null,
  };
}

export function normalizeGenre(genre: GenreDto) {
  return {
    mbid: genre.id ?? null,
    name: genre.name,
    voteCount: genre.count ?? null,
    disambiguation: text(genre.disambiguation),
  };
}

export function normalizeArtist(artist: ArtistDto) {
  return {
    mbid: artist.id,
    name: artist.name,
    sortName: text(artist['sort-name']),
    type: text(artist.type),
    disambiguation: text(artist.disambiguation),
    countryCode: text(artist.country),
    area: artist.area ? normalizeAreaReference(artist.area) : null,
    beginArea: artist['begin-area']
      ? normalizeAreaReference(artist['begin-area'])
      : null,
    endArea: artist['end-area']
      ? normalizeAreaReference(artist['end-area'])
      : null,
    lifeSpan: artist['life-span']
      ? normalizeLifeSpan(artist['life-span'])
      : null,
    aliases: artist.aliases?.map(normalizeAlias) ?? null,
    genres: artist.genres?.map(normalizeGenre) ?? null,
    tags:
      artist.tags?.map(({ name, count }) => ({
        name,
        voteCount: count ?? null,
      })) ?? null,
    relationships: artist.relations?.map(normalizeRelation) ?? null,
  };
}

export function normalizeArea(area: AreaDto) {
  return {
    ...normalizeAreaReference(area),
    mbid: area.id,
    name: area.name,
    aliases: area.aliases?.map(normalizeAlias) ?? null,
    lifeSpan: area['life-span'] ? normalizeLifeSpan(area['life-span']) : null,
    relationships: area.relations?.map(normalizeRelation) ?? null,
  };
}

export type MusicBrainzArtist = ReturnType<typeof normalizeArtist>;
export type MusicBrainzArea = ReturnType<typeof normalizeArea>;
export type MusicBrainzGenre = ReturnType<typeof normalizeGenre>;
