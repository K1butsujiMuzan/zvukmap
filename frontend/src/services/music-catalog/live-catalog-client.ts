import type {
  CatalogArtist,
  CatalogArtistPreview,
  CatalogCitySummary,
  CatalogFilterOptions,
  CatalogGenreSummary,
  CatalogMapCount,
  CatalogOption,
  CatalogPage,
  CatalogRegionCities,
  CatalogRelease,
  CatalogTerritoryKind,
  CatalogTerritoryStats,
} from '@/shared/types/live-catalog'
import type {
  ArtistFilters,
  MusicRelease,
  MusicTrack,
} from '@/shared/types/music-catalog'
import type { TourPartner, TourStop } from '@/shared/types/tours'
import { artistCatalogQuery } from '@/utils/artist-catalog-url'

export class CatalogRequestError extends Error {
  constructor(readonly status: number) {
    super(`Catalog request failed with ${status}`)
  }
}

async function request<T>(
  path: string,
  signal: AbortSignal,
  params?: URLSearchParams
) {
  const query = params?.toString()
  const response = await fetch(
    `/api/catalog/${path}${query ? `?${query}` : ''}`,
    { signal }
  )
  if (!response.ok) throw new CatalogRequestError(response.status)
  return (await response.json()) as T
}

function pageParams(cursor?: string) {
  return cursor ? new URLSearchParams({ cursor }) : undefined
}

export function getCityDirectoryPage(
  cursor: string | undefined,
  signal: AbortSignal
) {
  return request<CatalogPage<CatalogCitySummary>>(
    'city-directory',
    signal,
    pageParams(cursor)
  )
}

export function getCatalogArtists(
  query: string,
  cursor: string | undefined,
  signal: AbortSignal
) {
  const params = new URLSearchParams(query)
  if (cursor) params.set('cursor', cursor)
  return request<CatalogPage<CatalogArtist>>('artists', signal, params)
}

export function getCatalogOptions(signal: AbortSignal) {
  return request<CatalogFilterOptions>('filters', signal)
}

export function getTourGenres(signal: AbortSignal) {
  return request<CatalogOption[]>('tours/genres', signal)
}

export function getTourCounts(signal: AbortSignal) {
  return request<CatalogMapCount[]>('tours/counts', signal)
}

export function getTourPreview(query: string, signal: AbortSignal) {
  return request<TourStop[]>(
    'tours/preview',
    signal,
    new URLSearchParams(query)
  )
}

export function getTourPartners(
  cityId: string,
  query: string,
  cursor: string | undefined,
  signal: AbortSignal
) {
  const params = new URLSearchParams(query)
  if (cursor) params.set('cursor', cursor)
  return request<CatalogPage<TourPartner>>(
    `tours/partners/${encodeURIComponent(cityId)}`,
    signal,
    params
  )
}
export function getAnalyticsOptions(signal: AbortSignal) {
  return request<AnalyticsOptions>('analytics/options', signal)
}

export function getAnalyticsOverview(query: string, signal: AbortSignal) {
  return request<AnalyticsOverview>(
    'analytics/overview',
    signal,
    new URLSearchParams(query)
  )
}

export function getAnalyticsRegionCounts(query: string, signal: AbortSignal) {
  return request<CatalogMapCount[]>(
    'analytics/map',
    signal,
    new URLSearchParams(query)
  )
}

export function getAnalyticsRankings(
  query: string,
  level: AnalyticsLevel,
  signal: AbortSignal
) {
  const params = new URLSearchParams(query)
  params.set('level', level)
  return request<AnalyticsRankings>('analytics/ranking', signal, params)
}

export function compareAnalyticsTerritories(
  query: string,
  level: AnalyticsLevel,
  ids: readonly [string, string],
  signal: AbortSignal
) {
  const params = new URLSearchParams(query)
  params.set('level', level)
  for (const id of ids) params.append('id', id)
  return request<AnalyticsComparison>('analytics/compare', signal, params)
}

export function getGenreSummary(query: string, signal: AbortSignal) {
  return request<CatalogGenreSummary>(
    'genre-summary',
    signal,
    new URLSearchParams(query)
  )
}

export function getGenreMapCounts(query: string, signal: AbortSignal) {
  return request<CatalogMapCount[]>(
    'genre-layer',
    signal,
    new URLSearchParams(query)
  )
}

export function getTerritoryStats(
  kind: CatalogTerritoryKind,
  id: string,
  signal: AbortSignal
) {
  return request<CatalogTerritoryStats>(
    `territories/${kind}/${encodeURIComponent(id)}/stats`,
    signal
  )
}

export function getRegionCities(
  id: string,
  genreId: string | undefined,
  signal: AbortSignal
) {
  return request<CatalogRegionCities>(
    `territories/region/${encodeURIComponent(id)}/cities`,
    signal,
    artistCatalogQuery({ genreId })
  )
}

export async function getArtistPreview(artistId: string, signal: AbortSignal) {
  try {
    return await request<CatalogArtistPreview>(
      `artists/${encodeURIComponent(artistId)}/preview`,
      signal
    )
  } catch (error) {
    if (!(error instanceof CatalogRequestError) || error.status !== 404)
      throw error
  }
}

export function getCatalogCities(
  geography: Pick<ArtistFilters, 'countryCode' | 'regionId'>,
  signal: AbortSignal
) {
  return request<CatalogOption[]>(
    'cities',
    signal,
    artistCatalogQuery(geography)
  )
}

export function getRecordings(
  artistId: string,
  cursor: string | undefined,
  signal: AbortSignal
) {
  return request<CatalogPage<MusicTrack>>(
    `artists/${encodeURIComponent(artistId)}/recordings`,
    signal,
    pageParams(cursor)
  )
}

export function getReleases(
  artistId: string,
  cursor: string | undefined,
  signal: AbortSignal
) {
  return request<CatalogPage<MusicRelease>>(
    `artists/${encodeURIComponent(artistId)}/release-groups`,
    signal,
    pageParams(cursor)
  )
}

export function getRelease(
  artistId: string,
  groupId: string,
  includeGroup: boolean,
  signal: AbortSignal
) {
  return request<CatalogRelease>(
    `artists/${encodeURIComponent(artistId)}/release-group/${encodeURIComponent(groupId)}`,
    signal,
    includeGroup ? new URLSearchParams({ includeGroup: '1' }) : undefined
  )
}

export function getReleaseTracks(
  artistId: string,
  editionId: string,
  cursor: string | undefined,
  signal: AbortSignal
) {
  return request<CatalogPage<MusicTrack>>(
    `artists/${encodeURIComponent(artistId)}/releases/${encodeURIComponent(editionId)}/tracks`,
    signal,
    pageParams(cursor)
  )
}
import type {
  AnalyticsComparison,
  AnalyticsLevel,
  AnalyticsOptions,
  AnalyticsOverview,
  AnalyticsRankings,
} from '@/shared/types/analytics'
