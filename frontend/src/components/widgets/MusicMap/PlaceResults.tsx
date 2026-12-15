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
  catalogArtists,
  filteredArtists,
  activeGenre,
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
  catalogArtists: readonly Artist[]
  filteredArtists: readonly Artist[]
  activeGenre?: MusicGenre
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
        ? getArtistsAtPlace(catalogArtists, place)
        : artists,
    [activeGenre, artist, artists, catalogArtists, place]
  )

  return (
    <aside
      className={styles.results}
      aria-label={artist ? 'Предпросмотр группы' : 'Группы выбранного места'}
    >
      <header className={styles.resultsHeader}>
        <div>
          <p className={styles.placeKind}>
            {artist ? 'Группа' : placeKinds[place.kind]}
          </p>
          <h1 className={styles.placeName}>{artist?.name ?? place.name}</h1>
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label={
            artist ? 'Закрыть предпросмотр группы' : 'Закрыть список групп'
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
            {activeGenre ? `Группы · ${activeGenre.name}` : 'Группы'}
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
              {activeGenre
                ? 'В этом месте нет групп выбранного жанра.'
                : 'Для этого места пока нет групп.'}
            </p>
          )}
        </>
      )}
    </aside>
  )
}

function ArtistLinks({ artist }: { artist: Artist }) {
  return (
    <div className={styles.artistLinks}>
      <a href={artist.listenUrl} target="_blank" rel="noreferrer">
        Слушать
      </a>
      <a href={artist.profileUrl} target="_blank" rel="noreferrer">
        О группе
      </a>
    </div>
  )
}
