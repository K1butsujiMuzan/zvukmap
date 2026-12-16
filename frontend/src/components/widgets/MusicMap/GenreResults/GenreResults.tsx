import Link from 'next/link'

import type {
  Artist,
  ArtistFilters,
  MusicGenre,
} from '@/shared/types/music-catalog'
import { artistCatalogUrl } from '@/utils/artist-catalog-url'

import { ArtistResultsList } from '../ArtistResultsList'
import {
  CatalogCityRanking,
  CatalogStats,
} from '../CatalogSummary/CatalogSummary'
import type { CatalogCity } from '../data/catalog-geography'
import { MapIcon } from '../MapIcon'

import mapStyles from '../MusicMap.module.scss'
import styles from '../CatalogSummary/CatalogSummary.module.scss'

export function GenreResults({
  genre,
  artists,
  cities,
  filters,
  analyticsHref,
  onSelectCity,
  onSelectArtist,
  onClear,
  onClose,
}: {
  genre: MusicGenre
  artists: readonly Artist[]
  cities: ReadonlyMap<string, CatalogCity>
  filters: ArtistFilters
  analyticsHref: string
  onSelectCity: (city: CatalogCity) => void
  onSelectArtist: (artist: Artist) => void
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
          <MapIcon name="close" />
        </button>
      </header>

      <CatalogStats
        items={[
          { label: 'Исполнители', value: artists.length },
          { label: 'Города', value: cities.size },
        ]}
      />

      <h2 className={mapStyles.resultsTitle}>Города по числу исполнителей</h2>
      {cities.size ? (
        <CatalogCityRanking cities={cities} onSelectCity={onSelectCity} />
      ) : (
        <p className={mapStyles.empty}>
          По выбранным фильтрам исполнителей нет.
        </p>
      )}

      {artists.length > 0 && (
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
          <ArtistResultsList
            artists={artists.slice(0, 3)}
            filters={filters}
            showCity
            onSelect={onSelectArtist}
          />
        </section>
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
