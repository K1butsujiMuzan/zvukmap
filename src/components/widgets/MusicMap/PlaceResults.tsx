import type { MapPlace } from '@/shared/types/map-place'

import { getArtists } from './data/artists'

import styles from './MusicMap.module.scss'

const placeKinds = { city: 'Город', region: 'Регион', country: 'Страна' }

export function PlaceResults({
  place,
  onClose,
}: {
  place: MapPlace
  onClose: () => void
}) {
  const artists = getArtists(place)

  return (
    <aside className={styles.results} aria-label="Группы выбранного места">
      <header className={styles.resultsHeader}>
        <div>
          <p className={styles.placeKind}>{placeKinds[place.kind]}</p>
          <h1 className={styles.placeName}>{place.name}</h1>
        </div>
        <button
          type="button"
          className={styles.close}
          aria-label="Закрыть список групп"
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

      <h2 className={styles.resultsTitle}>Группы</h2>
      {artists.length ? (
        <ul className={styles.artists}>
          {artists.map(({ name, genre, origin, listenUrl, profileUrl }) => (
            <li className={styles.artist} key={name}>
              <h3>{name}</h3>
              <p>
                {place.kind === 'city'
                  ? genre
                  : `${origin.cityName} · ${genre}`}
              </p>
              <div className={styles.artistLinks}>
                <a href={listenUrl} target="_blank" rel="noreferrer">
                  Слушать
                </a>
                <a href={profileUrl} target="_blank" rel="noreferrer">
                  О группе
                </a>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>Для этого места пока нет групп.</p>
      )}
    </aside>
  )
}
