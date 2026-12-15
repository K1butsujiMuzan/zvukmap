import { useMemo, useState } from 'react'

import type { Artist, MusicGenre } from '@/shared/types/music-catalog'

import type { CatalogCity } from '../data/catalog-geography'

import mapStyles from '../MusicMap.module.scss'
import styles from './GenreResults.module.scss'

const CITY_PAGE_SIZE = 8

export function GenreResults({
  genre,
  artists,
  cities,
  onSelectCity,
  onClear,
  onClose,
}: {
  genre: MusicGenre
  artists: readonly Artist[]
  cities: ReadonlyMap<string, CatalogCity>
  onSelectCity: (city: CatalogCity) => void
  onClear: () => void
  onClose: () => void
}) {
  const [limit, setLimit] = useState(CITY_PAGE_SIZE)
  const rankedCities = useMemo(
    () =>
      [...cities.values()].sort(
        (a, b) =>
          b.count - a.count || a.place.name.localeCompare(b.place.name, 'ru')
      ),
    [cities]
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

      <dl className={styles.stats}>
        <div>
          <dt>Группы</dt>
          <dd>{artists.length}</dd>
        </div>
        <div>
          <dt>Города</dt>
          <dd>{cities.size}</dd>
        </div>
      </dl>

      <h2 className={mapStyles.resultsTitle}>Города по числу групп</h2>
      {rankedCities.length ? (
        <ol className={styles.ranking}>
          {rankedCities.slice(0, limit).map((city) => (
            <li key={city.place.id}>
              <button
                type="button"
                className={styles.city}
                onClick={() => onSelectCity(city)}
              >
                <span>{city.place.name}</span>
                <span className={styles.bar} aria-hidden="true">
                  <span
                    style={{
                      inlineSize: `${(city.count / rankedCities[0].count) * 100}%`,
                    }}
                  />
                </span>
                <strong>{city.count}</strong>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className={mapStyles.empty}>
          В каталоге пока нет групп этого жанра.
        </p>
      )}

      {rankedCities.length > limit && (
        <button
          type="button"
          className={styles.action}
          onClick={() => setLimit((current) => current + CITY_PAGE_SIZE)}
        >
          Показать ещё города
        </button>
      )}
      <button type="button" className={styles.action} onClick={onClear}>
        Сбросить фильтр
      </button>
    </aside>
  )
}
