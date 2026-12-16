import { useCallback } from 'react'

import { SkeletonRows, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { useCatalogResource } from '@/hooks/useCatalogResource'
import { getTerritoryStats } from '@/services/music-catalog/live-catalog-client'
import type { CatalogTerritoryKind } from '@/shared/types/live-catalog'
import type { MusicGenre } from '@/shared/types/music-catalog'

import { CatalogGenreFilter } from './CatalogSummary/CatalogGenreFilter'
import {
  CatalogStats,
  CatalogStatsSkeleton,
} from './CatalogSummary/CatalogSummary'
import summaryStyles from './CatalogSummary/CatalogSummary.module.scss'
import styles from './MusicMap.module.scss'

export function PlaceOverview({
  kind,
  id,
  activeGenre,
  onSelectGenre,
  onClearGenre,
}: {
  kind: CatalogTerritoryKind
  id: string
  activeGenre?: MusicGenre
  onSelectGenre: (genre: MusicGenre) => void
  onClearGenre: () => void
}) {
  const load = useCallback(
    (signal: AbortSignal) => getTerritoryStats(kind, id, signal),
    [kind, id]
  )
  const { result, retry } = useCatalogResource(load)
  const data = result.status === 'ready' ? result.data : undefined
  const types = data?.artistTypes
  const items = [
    { label: 'Исполнители', value: data?.artistCount },
    { label: 'Музыкальные группы', value: types?.group },
    { label: 'Сольные исполнители', value: types?.person },
    { label: 'Музыкальные жанры', value: data?.genres?.distinctGenreCount },
    { label: 'Без указанного типа', value: types?.unknown || undefined },
  ].flatMap(({ label, value }) =>
    typeof value === 'number' ? [{ label, value }] : []
  )

  return (
    <>
      <section>
        <h2 className={styles.resultsTitle}>Общая статистика</h2>
        {result.status === 'loading' && <CatalogStatsSkeleton />}
        {result.status === 'error' && (
          <div className={styles.empty} role="status">
            <p>Не удалось загрузить статистику.</p>
            <button
              type="button"
              className={styles.artistOrigin}
              onClick={retry}
            >
              Повторить
            </button>
          </div>
        )}
        {result.status === 'ready' &&
          (items.length > 0 ? (
            <CatalogStats items={items} />
          ) : (
            <p className={styles.empty}>
              Статистика по территории пока недоступна.
            </p>
          ))}
      </section>
      <CatalogGenreFilter
        genres={data?.genres?.items ?? []}
        artistCount={data?.artistCount ?? undefined}
        activeGenre={activeGenre}
        onSelect={onSelectGenre}
        onClear={onClearGenre}
      />
      {result.status === 'loading' && (
        <SkeletonStatus
          className={summaryStyles.genreFilter}
          label="Загружаем жанры…"
        >
          <SkeletonRows height={39} />
        </SkeletonStatus>
      )}
    </>
  )
}
