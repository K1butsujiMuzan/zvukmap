import { PAGES_CONFIG } from '@/shared/configs/pages.config'
import type { ArtistFilters } from '@/shared/types/music-catalog'

export type AnalyticsTab = 'overview' | 'genres' | 'comparison'

export function analyticsUrl({
  tab = 'overview',
  genreId,
  countryCode,
  regionId,
  cityId,
  kind,
}: ArtistFilters & { tab?: AnalyticsTab } = {}) {
  const params = new URLSearchParams()
  if (
    tab === 'comparison' ||
    (tab === 'genres' && !genreId) ||
    (tab === 'overview' && genreId)
  ) {
    params.set('tab', tab)
  }
  if (genreId) params.set('genre', genreId)
  if (countryCode) params.set('country', countryCode)
  if (regionId) params.set('region', regionId)
  if (cityId) params.set('city', cityId)
  if (kind) params.set('kind', kind)

  return params.size
    ? `${PAGES_CONFIG.ANALYTICS}?${params}`
    : PAGES_CONFIG.ANALYTICS
}

export function readAnalyticsTab(
  params: Pick<URLSearchParams, 'get'>
): AnalyticsTab {
  const tab = params.get('tab')
  if (tab === 'overview' || tab === 'genres' || tab === 'comparison') return tab
  return params.get('genre') ? 'genres' : 'overview'
}
