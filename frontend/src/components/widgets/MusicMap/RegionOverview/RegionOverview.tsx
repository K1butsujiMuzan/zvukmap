import { useCallback, useState } from 'react'

import { SkeletonRows, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { useCatalogResource } from '@/hooks/useCatalogResource'
import { getRegionCities } from '@/services/music-catalog/live-catalog-client'
import type { MapPlace } from '@/shared/types/map-place'
import { formatCount } from '@/utils/catalog-metrics'

import { CatalogCountList } from '../CatalogSummary/CatalogSummary'
import countStyles from '../CatalogSummary/CatalogSummary.module.scss'
import mapStyles from '../MusicMap.module.scss'
import styles from './RegionOverview.module.scss'

const cityPageSize = 4

export function RegionOverview({
  id,
  genreId,
  onSelectCity,
}: {
  id: string
  genreId?: string
  onSelectCity: (place: Extract<MapPlace, { kind: 'city' }>) => void
}) {
  const [limit, setLimit] = useState(cityPageSize)
  const load = useCallback(
    (signal: AbortSignal) => getRegionCities(id, genreId, signal),
    [id, genreId]
  )
  const { result, retry } = useCatalogResource(load)
  const data = result.status === 'ready' ? result.data : undefined

  return (
    <section className={styles.section}>
      <h2 className={mapStyles.resultsTitle}>
        Города региона{data && ` · ${formatCount(data.childrenCount)}`}
      </h2>
      {result.status === 'loading' && (
        <SkeletonStatus label="Загружаем города…">
          <SkeletonRows count={cityPageSize} height={39} />
        </SkeletonStatus>
      )}
      {result.status === 'error' && (
        <div className={mapStyles.empty} role="status">
          <p>Не удалось загрузить список городов.</p>
          <button
            type="button"
            className={mapStyles.artistOrigin}
            onClick={retry}
          >
            Повторить
          </button>
        </div>
      )}
      {data &&
        (data.items.length > 0 ? (
          <>
            <CatalogCountList
              ordered
              rows={data.items.slice(0, limit).map(({ place, count }) => ({
                id: place.id,
                name: place.name,
                count,
                onSelect: () => onSelectCity(place),
              }))}
            />
            {data.items.length > limit ? (
              <button
                type="button"
                className={countStyles.action}
                onClick={() => setLimit((value) => value + cityPageSize)}
              >
                Показать ещё города
              </button>
            ) : (
              data.hasMore && (
                <p className={mapStyles.empty}>
                  Показано городов — {data.items.length} из {data.childrenCount}
                  .
                </p>
              )
            )}
          </>
        ) : (
          <p className={mapStyles.empty}>
            Города региона пока отсутствуют в каталоге.
          </p>
        ))}
    </section>
  )
}
