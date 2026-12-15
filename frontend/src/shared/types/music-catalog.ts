export type MusicGenre = {
  id: string
  name: string
}

export type ArtistKind = 'group' | 'solo'

export type ArtistFilters = {
  genreId?: string
  regionId?: string
  cityId?: string
  kind?: ArtistKind
  hasCompositions?: boolean
  hasMusicLinks?: boolean
  hasSocialLinks?: boolean
  hasProfessionalContacts?: boolean
}

export type Artist = {
  id: string
  name: string
  kind: ArtistKind
  genres: readonly MusicGenre[]
  origin: {
    cityName: string
    cityId: string
    regionId: string
    regionName?: string
    countryCode: string
  }
  listenUrl?: string
  profileUrl?: string
  hasCompositions?: boolean
  hasSocialLinks?: boolean
  hasProfessionalContacts?: boolean
}

export type MusicCatalog = {
  artists: readonly Artist[]
  genres: readonly MusicGenre[]
}
