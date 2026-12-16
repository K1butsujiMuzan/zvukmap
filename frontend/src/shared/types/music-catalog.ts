export type MusicGenre = {
  id: string
  name: string
}

export type ArtistKind = 'group' | 'solo'

export type ArtistLink = {
  label: string
  url: string
}

export type ArtistFilters = {
  genreId?: string
  countryCode?: string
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
  listenLabel?: string
  profileUrl?: string
  imageUrl?: string
  socialLinks?: readonly ArtistLink[]
  professionalContacts?: readonly ArtistLink[]
  isDemo?: boolean
  hasCompositions?: boolean
  hasSocialLinks?: boolean
  hasProfessionalContacts?: boolean
}

export type MusicRelease = {
  id: string
  title: string
  type: 'album' | 'single' | 'ep' | 'other'
  year?: number
  imageUrl?: string
  listenUrl?: string
  sourceUrl?: string
}

export type MusicTrack = {
  id: string
  title: string
  durationSeconds?: number
  number?: string
  releaseId?: string
  listenUrl?: string
  previewUrl?: string
}

export type ArtistProfile = {
  artist: Artist
  foundedYear?: number
  bio?: readonly string[]
  releases: readonly MusicRelease[]
  tracks: readonly MusicTrack[]
}

export type MusicCatalog = {
  artists: readonly Artist[]
  genres: readonly MusicGenre[]
}
