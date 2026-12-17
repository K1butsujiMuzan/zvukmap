import type { CatalogOption, CatalogTerritoryStats } from './live-catalog'

export type AnalyticsLevel = 'city' | 'region'

export type AnalyticsTerritory = CatalogOption & {
  countryCode?: string
  regionId?: string
  regionName?: string
  count: number
}

export type AnalyticsOptions = {
  genres: CatalogOption[]
  territories: Record<AnalyticsLevel, AnalyticsTerritory[]>
}

type ArtistTypes = CatalogTerritoryStats['artistTypes']
type GenreCoverage = { distinctGenreCount: number }

export type AnalyticsOverview = {
  artistCount: number | null
  artistTypes: ArtistTypes
  geography: { cities: number; regions: number } | null
  genres:
    | (GenreCoverage & { items: (CatalogOption & { artistCount: number })[] })
    | null
}

export type AnalyticsRankings = {
  items: { area: CatalogOption; artistCount: number }[]
  hasMore: boolean
}

export type AnalyticsComparison = {
  genreAxis: CatalogOption[]
  items: {
    area: CatalogOption
    artistCount: number | null
    artistTypes: ArtistTypes
    genres: GenreCoverage | null
    genreSeries: { artistCount: number | null; artistShare: number | null }[]
  }[]
}
