import Link from 'next/link'

import type { Artist, MusicGenre } from '@/shared/types/music-catalog'

import {
  CatalogCityRanking,
  CatalogTotals,
} from '../CatalogSummary/CatalogSummary'
import type { CatalogCity } from '../data/catalog-geography'

import mapStyles from '../MusicMap.module.scss'
import styles from '../CatalogSummary/CatalogSummary.module.scss'

export function GenreResults({
  genre,
  artists,
  cities,
  catalogUrl,
  analyticsHref,
  onSelectCity,
  onClear,
  onClose,
}: {
  genre: MusicGenre
  artists: readonly Artist[]
  cities: ReadonlyMap<string, CatalogCity>
  catalogUrl: string
  analyticsHref: string
  onSelectCity: (city: CatalogCity) => void
  onClear: () => void
  onClose: () => void
}) {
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
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
          >
            <path d="m6 6 12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      <CatalogTotals artists={artists.length} cities={cities.size} />

      <div className={mapStyles.resultsSectionHeading}>
        <h2 className={mapStyles.resultsTitle}>Города по числу исполнителей</h2>
        {artists.length > 0 && (
          <Link className={mapStyles.catalogLink} href={catalogUrl}>
            Все в каталоге →
          </Link>
        )}
      </div>
      {cities.size ? (
        <CatalogCityRanking cities={cities} onSelectCity={onSelectCity} />
      ) : (
        <p className={mapStyles.empty}>
          По выбранным фильтрам исполнителей нет.
        </p>
      )}

      <Link className={mapStyles.catalogLink} href={analyticsHref}>
        Открыть аналитику жанра →
      </Link>
      <button type="button" className={styles.action} onClick={onClear}>
        Сбросить жанр
      </button>
    </aside>
  )
}
