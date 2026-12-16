import { useCallback } from 'react'

import { Skeleton, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { useCatalogPages } from '@/hooks/useCatalogPages'
import { getCatalogArtists } from '@/services/music-catalog/live-catalog-client'
import { ARTIST_AVAILABILITY_FILTERS } from '@/shared/constants/artist-filters'
import type { CatalogArtist } from '@/shared/types/live-catalog'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import { artistCatalogQuery } from '@/utils/artist-catalog-url'

import { ArtistResultsList } from './ArtistResultsList'
import styles from './MusicMap.module.scss'

const previewSize = 6

export function PlaceArtistResults({
  filters,
  showCity,
  onSelect,
}: {
  filters: ArtistFilters
  showCity: boolean
  onSelect?: (artist: CatalogArtist) => void
}) {
  const query = artistCatalogQuery(filters).toString()
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      getCatalogArtists(query, cursor, signal),
    [query]
  )
  const { page, hasError, loading, loadMore } = useCatalogPages(load)

  if (hasError) {
    return (
      <div className={styles.empty} role="status">
        <p>Не удалось загрузить исполнителей.</p>
        <button
          type="button"
          className={styles.artistOrigin}
          onClick={loadMore}
        >
          Повторить
        </button>
      </div>
    )
  }
  if (loading) {
    return (
      <SkeletonStatus
        className={styles.artists}
        label="Загружаем исполнителей…"
      >
        {[0, 1, 2].map((item) => (
          <div className={styles.artist} key={item} aria-hidden="true">
            <Skeleton width="59%" height={18} />
            <Skeleton width="79%" height={13} />
            <Skeleton width="39%" height={13} />
          </div>
        ))}
      </SkeletonStatus>
    )
  }
  const artists = page?.items.slice(0, previewSize) ?? []

  return (
    <>
      {ARTIST_AVAILABILITY_FILTERS.some(({ key }) => filters[key]) && (
        <p className={styles.empty}>
          Условия по наличию композиций, ссылок и контактов пока недоступны для
          этих результатов.
        </p>
      )}
      {artists.length ? (
        <ArtistResultsList
          artists={artists}
          filters={filters}
          showCity={showCity}
          onSelect={onSelect}
        />
      ) : (
        <p className={styles.empty}>По выбранным условиям исполнителей нет.</p>
      )}
    </>
  )
}
