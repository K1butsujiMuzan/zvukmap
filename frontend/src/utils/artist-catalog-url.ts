import { PAGES_CONFIG } from '@/shared/configs/pages.config'
import { ARTIST_AVAILABILITY_FILTERS } from '@/shared/constants/artist-filters'
import type { ArtistFilters } from '@/shared/types/music-catalog'

export function readArtistFilters(
  params: Pick<URLSearchParams, 'get'>
): ArtistFilters {
  const kind = params.get('kind')
  const filters: ArtistFilters = {
    genreId: params.get('genre') || undefined,
    regionId: params.get('region') || undefined,
    cityId: params.get('city') || undefined,
    kind: kind === 'group' || kind === 'solo' ? kind : undefined,
  }

  for (const { key, param } of ARTIST_AVAILABILITY_FILTERS) {
    if (params.get(param) === '1') {
      filters[key] = true
    }
  }
  return filters
}

export function artistCatalogUrl(filters: ArtistFilters = {}) {
  const params = new URLSearchParams()
  const { genreId, regionId, cityId, kind } = filters

  if (genreId) params.set('genre', genreId)
  if (regionId) params.set('region', regionId)
  if (cityId) params.set('city', cityId)
  if (kind) params.set('kind', kind)

  for (const { key, param } of ARTIST_AVAILABILITY_FILTERS) {
    if (filters[key]) {
      params.set(param, '1')
    }
  }

  const query = params.toString()
  return query ? `${PAGES_CONFIG.ARTISTS}?${query}` : PAGES_CONFIG.ARTISTS
}

export function artistProfileUrl(
  id: string,
  filters: ArtistFilters = {},
  tab?: 'overview' | 'tracks' | 'albums'
) {
  const params = new URLSearchParams(artistCatalogUrl(filters).split('?')[1])
  if (tab) params.set('tab', tab)
  const query = params.toString()
  const url = `${PAGES_CONFIG.ARTISTS}/${encodeURIComponent(id)}`
  return query ? `${url}?${query}` : url
}
