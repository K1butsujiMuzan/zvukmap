import { useCallback, useMemo } from 'react'

import { useCatalogResource } from '@/hooks/useCatalogResource'
import { getGenreMapCounts } from '@/services/music-catalog/live-catalog-client'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import { artistCatalogQuery } from '@/utils/artist-catalog-url'
import { hasAvailabilityFilters } from '@/utils/filter-artists'

import type { MapLayerCounts, MapLayerSettings } from './map-layer-settings'

const emptyLayer: MapLayerCounts = { counts: new Map(), maximum: 0 }

export function useGenreMapLayer(
  filters: ArtistFilters,
  layer: MapLayerSettings
) {
  const kind = layer.metric === 'artists' ? filters.kind : layer.metric
  const hasConflict = Boolean(filters.kind && kind !== filters.kind)
  const supported = Boolean(filters.genreId && !hasAvailabilityFilters(filters))
  const enabled = supported && !hasConflict
  const params = artistCatalogQuery({ ...filters, kind })
  params.set('level', layer.level)
  const query = params.toString()
  const load = useCallback(
    (signal: AbortSignal) => getGenreMapCounts(query, signal),
    [query]
  )
  const { result, retry } = useCatalogResource(enabled ? load : undefined)
  const counts = useMemo((): MapLayerCounts | undefined => {
    if (supported && hasConflict) return emptyLayer
    if (result.status !== 'ready') return

    return {
      counts: new Map(result.data.map(({ id, count }) => [id, count])),
      maximum: result.data.reduce(
        (maximum, { count }) => Math.max(maximum, count),
        0
      ),
    }
  }, [supported, hasConflict, result])

  return {
    counts,
    isLoading: enabled && result.status === 'loading',
    hasError: enabled && result.status === 'error',
    retry,
  }
}
