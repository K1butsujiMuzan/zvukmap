import { useCallback } from 'react'

import { SkeletonRows, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { useCatalogPages } from '@/hooks/useCatalogPages'
import { getCatalogArtists } from '@/services/music-catalog/live-catalog-client'

import type { MapSearchResult } from './search-map'
import styles from './MapSearch.module.scss'

type SelectResult = (result: MapSearchResult) => void

export function SearchResultGroup({
  title,
  results,
  limit = results.length,
  onSelect,
}: {
  title: string
  results: MapSearchResult[]
  limit?: number
  onSelect: SelectResult
}) {
  return (
    <section className={styles.resultGroup}>
      <h3>
        {title} <span>· {results.length}</span>
      </h3>
      <ul className={styles.resultList}>
        {results.slice(0, limit).map((result) => (
          <li key={result.id}>
            <button
              type="button"
              className={styles.result}
              onClick={() => onSelect(result)}
            >
              <span className={styles.resultText}>
                <strong>{result.name}</strong>
                {result.context && <small>{result.context}</small>}
              </span>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <path d="m9 6 6 6-6 6" />
              </svg>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ArtistSearchSkeleton() {
  return (
    <SkeletonStatus label="Ищем исполнителей…">
      <SkeletonRows count={3} height={46} />
    </SkeletonStatus>
  )
}

export function ArtistSearchResults({
  request,
  showEmpty,
  onSelect,
}: {
  request: string
  showEmpty: boolean
  onSelect: SelectResult
}) {
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      getCatalogArtists(request, cursor, signal),
    [request]
  )
  const { page, loading, hasError, loadMore } = useCatalogPages(load)
  const results =
    page?.items.map((artist): MapSearchResult => ({
      kind: 'artist',
      id: artist.id,
      name: artist.name,
      artist,
      context: [
        artist.disambiguation,
        artist.origin?.cityName ?? artist.origin?.areaName,
        artist.genres[0]?.name,
      ]
        .filter(Boolean)
        .join(' · '),
    })) ?? []

  return (
    <>
      {page && (
        <span className="visually-hidden" role="status">
          Показано исполнителей — {results.length}
        </span>
      )}
      {results.length > 0 && (
        <SearchResultGroup
          title="Исполнители"
          results={results}
          onSelect={onSelect}
        />
      )}
      {showEmpty && page && !results.length && (
        <p className={styles.status} role="status">
          Ничего не найдено.
        </p>
      )}
      {loading && <ArtistSearchSkeleton />}
      {hasError ? (
        <div className={styles.status} role="status">
          <p>
            {page
              ? 'Не удалось загрузить ещё исполнителей.'
              : 'Не удалось найти исполнителей.'}
          </p>
          <button type="button" className={styles.more} onClick={loadMore}>
            Повторить поиск исполнителей
          </button>
        </div>
      ) : (
        page?.nextCursor &&
        !loading && (
          <button type="button" className={styles.more} onClick={loadMore}>
            Показать ещё исполнителей
          </button>
        )
      )}
    </>
  )
}
