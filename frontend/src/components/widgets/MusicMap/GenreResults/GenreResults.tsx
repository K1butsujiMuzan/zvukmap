import Link from 'next/link'
import { useCallback, useState } from 'react'

import { SkeletonRows, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { useCatalogResource } from '@/hooks/useCatalogResource'
import { getGenreSummary } from '@/services/music-catalog/live-catalog-client'
import type { CatalogArtist } from '@/shared/types/live-catalog'
import type { ArtistFilters, MusicGenre } from '@/shared/types/music-catalog'
import {
  artistCatalogQuery,
  artistCatalogUrl,
} from '@/utils/artist-catalog-url'
import { hasAvailabilityFilters } from '@/utils/filter-artists'

import {
  CatalogCountList,
  CatalogStats,
  CatalogStatsSkeleton,
} from '../CatalogSummary/CatalogSummary'
import { MapIcon } from '../MapIcon'
import { PlaceArtistResults } from '../PlaceArtistResults'

import mapStyles from '../MusicMap.module.scss'
import styles from '../CatalogSummary/CatalogSummary.module.scss'

const CITY_PAGE_SIZE = 8

export function GenreResults({
  genre,
  filters,
  analyticsHref,
  onSelectCity,
  onSelectArtist,
  onClear,
  onClose,
}: {
  genre: MusicGenre
  filters: ArtistFilters
  analyticsHref: string
  onSelectCity: (id: string) => void
  onSelectArtist: (artist: CatalogArtist) => void
  onClear: () => void
  onClose: () => void
}) {
  const [limit, setLimit] = useState(CITY_PAGE_SIZE)
  const query = artistCatalogQuery(filters).toString()
  const showSummary = !hasAvailabilityFilters(filters)
  const load = useCallback(
    (signal: AbortSignal) => getGenreSummary(query, signal),
    [query]
  )
  const { result, retry } = useCatalogResource(showSummary ? load : undefined)
  const summary = result.status === 'ready' ? result.data : undefined
  const stats = [
    { label: 'Исполнители', value: summary?.artistCount },
    { label: 'Города', value: summary?.cityCount },
  ].flatMap(({ label, value }) =>
    typeof value === 'number' ? [{ label, value }] : []
  )

  return (
    <aside className={mapStyles.results} aria-label="География жанра">
      <header className={mapStyles.resultsHeader}>
        <div>
          <p className={mapStyles.placeKind}>География жанра</p>
          <h1 className={mapStyles.placeName}>{genre.name}</h1>
        </div>
        <button
          type="button"
          className={mapStyles.close}
          aria-label="Закрыть географию жанра"
          onClick={onClose}
        >
          <MapIcon name="close" />
        </button>
      </header>

      {!showSummary && (
        <p className={mapStyles.empty}>
          Сводка и рейтинг доступны без фильтров по наличию композиций, ссылок и
          контактов.
        </p>
      )}
      {showSummary && result.status === 'loading' && (
        <>
          <CatalogStatsSkeleton count={2} />
          <SkeletonStatus label="Загружаем рейтинг городов…">
            <SkeletonRows height={39} />
          </SkeletonStatus>
        </>
      )}
      {result.status === 'error' && (
        <div className={mapStyles.empty} role="status">
          <p>Не удалось загрузить статистику жанра.</p>
          <button
            type="button"
            className={mapStyles.artistOrigin}
            onClick={retry}
          >
            Повторить
          </button>
        </div>
      )}
      {summary && (
        <>
          {stats.length > 0 && <CatalogStats items={stats} />}
          <h2 className={mapStyles.resultsTitle}>
            Города по числу исполнителей
          </h2>
          {summary.cities.length > 0 ? (
            <CatalogCountList
              ordered
              rows={summary.cities.slice(0, limit).map((city) => ({
                ...city,
                onSelect: () => onSelectCity(city.id),
              }))}
            />
          ) : (
            <p className={mapStyles.empty}>
              {summary.artistCount === null
                ? 'Статистика по территории пока недоступна.'
                : 'Городов с исполнителями по этим фильтрам нет.'}
            </p>
          )}
          {summary.cities.length > limit ? (
            <button
              type="button"
              className={styles.action}
              onClick={() => setLimit((value) => value + CITY_PAGE_SIZE)}
            >
              Показать ещё города
            </button>
          ) : (
            summary.hasMoreCities && (
              <p className={mapStyles.empty}>
                Показаны первые {summary.cities.length} городов в рейтинге.
              </p>
            )
          )}
        </>
      )}
      <section className={mapStyles.genreArtists}>
        <div className={mapStyles.resultsSectionHeading}>
          <h2 className={mapStyles.resultsTitle}>Исполнители жанра</h2>
          <Link
            className={mapStyles.catalogLink}
            href={artistCatalogUrl(filters)}
          >
            Все в каталоге →
          </Link>
        </div>
        <PlaceArtistResults
          filters={filters}
          showCity
          onSelect={onSelectArtist}
          limit={3}
        />
      </section>
      <Link className={mapStyles.catalogLink} href={analyticsHref}>
        Открыть аналитику жанра →
      </Link>
      <button type="button" className={styles.action} onClick={onClear}>
        Сбросить жанр
      </button>
    </aside>
  )
}
