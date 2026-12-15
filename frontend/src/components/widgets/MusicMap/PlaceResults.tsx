import type { MapPlace } from '@/shared/types/map-place'

import { getArtists } from './data/artists'
import type { Artist } from './data/artists'

import styles from './MusicMap.module.scss'

const placeKinds = { city: 'Город', region: 'Регион', country: 'Страна' }

export function PlaceResults({
  place,
  artist,
  onShowPlace,
  onClose,
}: {
  place: MapPlace
  artist?: Artist
  onShowPlace: () => void
  onClose: () => void
}) {
  const artists = artist ? [] : getArtists(place)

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
          <p>{artist.genre}</p>
          <ArtistLinks artist={artist} />
        </div>
      ) : (
        <>
          <h2 className={styles.resultsTitle}>Группы</h2>
          {artists.length ? (
            <ul className={styles.artists}>
              {artists.map((entry) => (
                <li className={styles.artist} key={entry.id}>
                  <h3>{entry.name}</h3>
                  <p>
                    {place.kind === 'city'
                      ? entry.genre
                      : `${entry.origin.cityName} · ${entry.genre}`}
                  </p>
                  <ArtistLinks artist={entry} />
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>Для этого места пока нет групп.</p>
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
