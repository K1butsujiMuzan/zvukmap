import Link from 'next/link'

import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type { Artist, ArtistFilters } from '@/shared/types/music-catalog'
import { artistProfileUrl } from '@/utils/artist-catalog-url'

import styles from './MusicMap.module.scss'

export function ArtistResultsList({
  artists,
  filters,
  showCity,
  onSelect,
}: {
  artists: readonly Artist[]
  filters: ArtistFilters
  showCity?: boolean
  onSelect: (artist: Artist) => void
}) {
  return (
    <ul className={styles.artists}>
      {artists.map((artist) => (
        <li className={styles.artist} key={artist.id}>
          <h3>
            <button
              type="button"
              className={styles.artistOrigin}
              onClick={() => onSelect(artist)}
            >
              {artist.name}
            </button>
          </h3>
          <p>
            {[
              showCity ? artist.origin.cityName : undefined,
              ARTIST_KIND_LABELS[artist.kind],
              artist.genres[0]?.name,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className={styles.artistLinks}>
            {artist.listenUrl && (
              <a href={artist.listenUrl} target="_blank" rel="noreferrer">
                Слушать
              </a>
            )}
            <Link href={artistProfileUrl(artist.id, filters)}>
              Открыть профиль
            </Link>
          </div>
        </li>
      ))}
    </ul>
  )
}
