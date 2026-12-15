import type { MapPlace } from '@/shared/types/map-place'
import type { Artist, MusicGenre } from '@/shared/types/music-catalog'

import { getArtistsAtPlace } from './data/catalog-geography'

import styles from './MusicMap.module.scss'

const placeKinds = { city: 'Город', region: 'Регион', country: 'Страна' }

export function PlaceResults({
  place,
  artist,
  catalogArtists,
  activeGenre,
  isCatalogLoading,
  catalogError,
  onRetry,
  onShowPlace,
  onClose,
}: {
  place: MapPlace
  artist?: Artist
  catalogArtists: readonly Artist[]
  activeGenre?: MusicGenre
  isCatalogLoading: boolean
  catalogError: boolean
  onRetry: () => void
  onShowPlace: () => void
  onClose: () => void
}) {
  const artists = artist ? [] : getArtistsAtPlace(catalogArtists, place)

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
      ) : (
        <>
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
                  <h3>{entry.name}</h3>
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
