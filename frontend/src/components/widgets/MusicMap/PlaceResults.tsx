import Link from 'next/link'
import { useMemo } from 'react'

import type { MapPlace } from '@/shared/types/map-place'
import type {
  Artist,
  ArtistFilters,
  MusicGenre,
} from '@/shared/types/music-catalog'
import { analyticsUrl } from '@/utils/analytics-url'
import { artistCatalogUrl } from '@/utils/artist-catalog-url'
import { cityPassportUrl } from '@/utils/city-urls'
import { hasArtistFilters } from '@/utils/filter-artists'
import { tourUrl } from '@/utils/tour-url'

import { ArtistResultsList } from './ArtistResultsList'
import { CityOverview } from './CityOverview'
import { getArtistsAtPlace } from './data/catalog-geography'
import type { CatalogCity } from './data/catalog-geography'
import { MapIcon } from './MapIcon'
import { RegionOverview } from './RegionOverview/RegionOverview'

import styles from './MusicMap.module.scss'

const placeKinds = {
  city: 'Музыкальный обзор города',
  region: 'Музыкальный обзор региона',
  country: 'Страна',
}

export function PlaceResults({
  place,
  artistsWithoutGenreFilter,
  filteredArtists,
  activeGenre,
  filters,
  isCatalogLoading,
  catalogError,
  onRetry,
  onClose,
  onSelectArtist,
  onSelectGenre,
  onClearGenre,
  onSelectCity,
}: {
  place: MapPlace
  artistsWithoutGenreFilter: readonly Artist[]
  filteredArtists: readonly Artist[]
  activeGenre?: MusicGenre
  filters: ArtistFilters
  isCatalogLoading: boolean
  catalogError: boolean
  onRetry: () => void
  onClose: () => void
  onSelectArtist: (artist: Artist) => void
  onSelectGenre: (genre: MusicGenre) => void
  onClearGenre: () => void
  onSelectCity: (city: CatalogCity) => void
}) {
  const artists = useMemo(
    () => getArtistsAtPlace(filteredArtists, place),
    [filteredArtists, place]
  )
  const artistsForGenres = useMemo(
    () =>
      place.kind !== 'country' && activeGenre
        ? getArtistsAtPlace(artistsWithoutGenreFilter, place)
        : artists,
    [activeGenre, artists, artistsWithoutGenreFilter, place]
  )
  const catalogUrl =
    place.kind === 'city'
      ? artistCatalogUrl({ ...filters, cityId: place.id })
      : place.kind === 'region'
        ? artistCatalogUrl({ ...filters, regionId: place.id })
        : undefined
  const comparisonHref =
    catalogUrl &&
    analyticsUrl({
      tab: 'comparison',
      genreId: filters.genreId,
      kind: filters.kind,
      cityId: place.kind === 'city' ? place.id : undefined,
      regionId: place.kind === 'region' ? place.id : undefined,
    })
  const isCatalogReady = !isCatalogLoading && !catalogError

  return (
    <aside className={styles.results} aria-label="Исполнители выбранного места">
      <header className={styles.resultsHeader}>
        <div>
          <p className={styles.placeKind}>{placeKinds[place.kind]}</p>
          <h1 className={styles.placeName}>{place.name}</h1>
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label="Закрыть список исполнителей"
          onClick={onClose}
        >
          <MapIcon name="close" />
        </button>
      </header>

      {place.kind === 'city' && (
        <div className={styles.placeLinks}>
          <Link
            className={styles.catalogLink}
            href={cityPassportUrl(place.id, filters.genreId)}
          >
            Открыть музыкальный паспорт →
          </Link>
          <Link className={styles.catalogLink} href={tourUrl([place.id])}>
            Добавить в маршрут →
          </Link>
        </div>
      )}
      {isCatalogReady && place.kind === 'city' && (
        <CityOverview
          visibleArtists={artists}
          artistsForGenres={artistsForGenres}
          activeGenre={activeGenre}
          onSelectGenre={onSelectGenre}
          onClearGenre={onClearGenre}
        />
      )}
      {isCatalogReady && place.kind === 'region' && (
        <RegionOverview
          key={place.id}
          regionalArtists={artistsForGenres}
          visibleArtists={artists}
          activeGenre={activeGenre}
          onSelectGenre={onSelectGenre}
          onClearGenre={onClearGenre}
          onSelectCity={onSelectCity}
        />
      )}
      <div className={styles.resultsSectionHeading}>
        <h2 className={styles.resultsTitle}>
          {activeGenre ? `Исполнители · ${activeGenre.name}` : 'Исполнители'}
        </h2>
        {catalogUrl && artists.length > 0 && (
          <Link className={styles.catalogLink} href={catalogUrl}>
            Все в каталоге →
          </Link>
        )}
      </div>
      {catalogError ? (
        <div className={styles.empty} role="status">
          <p>Не удалось загрузить каталог.</p>
          <button
            type="button"
            className={styles.artistOrigin}
            onClick={onRetry}
          >
            Повторить
          </button>
        </div>
      ) : isCatalogLoading ? (
        <p className={styles.empty} role="status">
          Загружаем каталог…
        </p>
      ) : artists.length ? (
        <ArtistResultsList
          artists={artists}
          filters={filters}
          showCity={place.kind !== 'city'}
          onSelect={onSelectArtist}
        />
      ) : (
        <p className={styles.empty}>
          {hasArtistFilters(filters)
            ? 'Для этого места нет исполнителей по выбранным фильтрам.'
            : 'Для этого места пока нет исполнителей.'}
        </p>
      )}
      {comparisonHref && artistsForGenres.length > 0 && (
        <Link className={styles.catalogLink} href={comparisonHref}>
          Сравнить территории →
        </Link>
      )}
    </aside>
  )
}
