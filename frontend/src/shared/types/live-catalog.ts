import type {
  Artist,
  ArtistKind,
  MusicGenre,
  MusicRelease,
  MusicTrack,
} from './music-catalog'
import type { MapPlace } from './map-place'

export type CatalogArtist = Omit<Artist, 'kind' | 'origin'> & {
  disambiguation?: string
  imageAttribution?: CatalogImageAttribution
  kind?: ArtistKind
  origin?: Partial<Artist['origin']> & { areaName?: string }
  musicLinks?: Artist['socialLinks']
}

export type CatalogImageAttribution = {
  author: string
  filePageUrl: string
  licenseName: string
  licenseUrl: string
  attributionText: string
}

export type CatalogPage<Item> = {
  items: Item[]
  nextCursor: string | null
}

export type CatalogOption = { id: string; name: string }

export type CatalogCitySummary = {
  id: string
  name: string
  countryCode?: string
  countryName?: string
  regionName?: string
  artistCount: number
  onMap: boolean
}

export type CatalogFilterOptions = {
  genres: CatalogOption[]
  countries: CatalogOption[]
  regions: (CatalogOption & { countryCode?: string })[]
}

export type CatalogTerritoryKind = 'city' | 'region'

export type CatalogMapCount = { id: string; count: number }

export type CatalogGenreSummary = {
  artistCount: number | null
  cityCount: number | null
  cities: (CatalogOption & { count: number })[]
  hasMoreCities: boolean
}

export type CatalogTerritoryStats = {
  artistCount: number | null
  artistTypes: { group: number; person: number; unknown: number } | null
  genres: {
    distinctGenreCount: number
    items: { genre: MusicGenre; count: number }[]
  } | null
}

export type CatalogRegionCities = {
  childrenCount: number
  hasMore: boolean
  items: {
    place: Extract<MapPlace, { kind: 'city' }>
    count: number | null
  }[]
}

export type CatalogArtistPreview = {
  artist: CatalogArtist
  foundedYear?: number
  tracks: readonly MusicTrack[] | null
}

export type CatalogProfile = {
  artist: CatalogArtist
  foundedYear?: number
  aliases: string[]
  members: CatalogOption[]
  groups: CatalogOption[]
  tracks: CatalogPage<MusicTrack> | null
  releases: CatalogPage<MusicRelease> | null
}

export type CatalogRelease = {
  release: MusicRelease
  editionId: string
  tracks: CatalogPage<MusicTrack>
}
