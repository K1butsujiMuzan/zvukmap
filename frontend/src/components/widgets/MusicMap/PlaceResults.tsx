import { useMemo } from 'react'

import type { MapPlace } from '@/shared/types/map-place'
import type { Artist, MusicGenre } from '@/shared/types/music-catalog'

import { getArtistsAtPlace } from './data/catalog-geography'
import type { CatalogCity } from './data/catalog-geography'
import { RegionOverview } from './RegionOverview/RegionOverview'

import styles from './MusicMap.module.scss'

const placeKinds = {
  city: 'Город',
  region: 'Музыкальный обзор региона',
  country: 'Страна',
}

type RegionActions = {
  onSelectGenre: (genre: MusicGenre) => void
  onClearGenre: () => void
  onSelectCity: (city: CatalogCity) => void
  onSelectArtist: (artist: Artist) => void
}

export function PlaceResults({
  place,
  artist,
  artistsWithoutGenreFilter,
  filteredArtists,
  activeGenre,
  hasFilters,
  isCatalogLoading,
  catalogError,
  onRetry,
  onShowPlace,
  onClose,
  regionActions,
  onBackToRegion,
}: {
  place: MapPlace
  artist?: Artist
  artistsWithoutGenreFilter: readonly Artist[]
  filteredArtists: readonly Artist[]
  activeGenre?: MusicGenre
  hasFilters: boolean
  isCatalogLoading: boolean
  catalogError: boolean
  onRetry: () => void
  onShowPlace: () => void
  onClose: () => void
  regionActions?: RegionActions
  onBackToRegion?: () => void
}) {
  const artists = useMemo(
    () => (artist ? [] : getArtistsAtPlace(filteredArtists, place)),
    [artist, filteredArtists, place]
  )
  const regionalArtists = useMemo(
    () =>
      !artist && place.kind === 'region' && activeGenre
        ? getArtistsAtPlace(artistsWithoutGenreFilter, place)
        : artists,
    [activeGenre, artist, artists, artistsWithoutGenreFilter, place]
  )

  return (
    <aside
      className={styles.results}
      aria-label={
        artist ? 'Предпросмотр исполнителя' : 'Исполнители выбранного места'
      }
    >
      <header className={styles.resultsHeader}>
        <div>
          <p className={styles.placeKind}>
            {artist ? artistKinds[artist.kind] : placeKinds[place.kind]}
          </p>
          <h1 className={styles.placeName}>{artist?.name ?? place.name}</h1>
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label={
            artist ? 'Закрыть предпросмотр' : 'Закрыть список исполнителей'
          }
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

      {artist ? (
        <>
          {onBackToRegion && (
            <button
              type="button"
              className={`${styles.artistOrigin} ${styles.backToRegion}`}
              onClick={onBackToRegion}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path d="M19 12H5m6-6-6 6 6 6" />
              </svg>
              К обзору региона
            </button>
          )}
          <div className={styles.artist}>
            <button
              type="button"
              className={styles.artistOrigin}
              onClick={onShowPlace}
            >
              {place.name}
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <path d="M5 12h14m-6-6 6 6-6 6" />
              </svg>
            </button>
            {artist.genres[0] && <p>{artist.genres[0].name}</p>}
            <ArtistLinks artist={artist} />
          </div>
        </>
      ) : (
        <>
          {place.kind === 'region' &&
            regionActions &&
            !isCatalogLoading &&
            !catalogError && (
              <RegionOverview
                key={place.id}
                regionalArtists={regionalArtists}
                visibleArtists={artists}
                activeGenre={activeGenre}
                onSelectGenre={regionActions.onSelectGenre}
                onClearGenre={regionActions.onClearGenre}
                onSelectCity={regionActions.onSelectCity}
              />
            )}
          <h2 className={styles.resultsTitle}>
            {activeGenre ? `Исполнители · ${activeGenre.name}` : 'Исполнители'}
          </h2>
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
            <ul className={styles.artists}>
              {artists.map((entry) => (
                <li className={styles.artist} key={entry.id}>
                  <h3>
                    {regionActions ? (
                      <button
                        type="button"
                        className={styles.artistOrigin}
                        onClick={() => regionActions.onSelectArtist(entry)}
                      >
                        {entry.name}
                      </button>
                    ) : (
                      entry.name
                    )}
                  </h3>
                  <p>
                    {[
                      place.kind === 'city' ? undefined : entry.origin.cityName,
                      artistKinds[entry.kind],
                      entry.genres[0]?.name,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <ArtistLinks artist={entry} />
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>
              {hasFilters
                ? 'Для этого места нет исполнителей по выбранным фильтрам.'
                : 'Для этого места пока нет исполнителей.'}
            </p>
          )}
        </>
      )}
    </aside>
  )
}

const artistKinds = {
  group: 'Музыкальная группа',
  solo: 'Сольный исполнитель',
}

function ArtistLinks({ artist }: { artist: Artist }) {
  if (!artist.listenUrl && !artist.profileUrl) {
    return null
  }

  return (
    <div className={styles.artistLinks}>
      {artist.listenUrl && (
        <a href={artist.listenUrl} target="_blank" rel="noreferrer">
          Слушать
        </a>
      )}
      {artist.profileUrl && (
        <a href={artist.profileUrl} target="_blank" rel="noreferrer">
          {artist.kind === 'group' ? 'О группе' : 'Профиль'}
        </a>
      )}
    </div>
  )
}
