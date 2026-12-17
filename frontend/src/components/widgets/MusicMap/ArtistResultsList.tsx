import Link from 'next/link'

import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type { CatalogArtist } from '@/shared/types/live-catalog'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import { artistProfileUrl } from '@/utils/artist-catalog-url'

import styles from './MusicMap.module.scss'

export function ArtistResultsList<Performer extends CatalogArtist>({
  artists,
  filters,
  showCity,
  onSelect,
}: {
  artists: readonly Performer[]
  filters: ArtistFilters
  showCity?: boolean
  onSelect?: (artist: Performer) => void
}) {
  return (
    <ul className={styles.artists}>
      {artists.map((artist) => {
        const href = artistProfileUrl(artist.id, filters)
        const kind = artist.kind
          ? ARTIST_KIND_LABELS[artist.kind]
          : 'Исполнитель'
        return (
          <li className={styles.artist} key={artist.id}>
            <h3>
              {onSelect ? (
                <button
                  type="button"
                  className={styles.artistOrigin}
                  onClick={() => onSelect(artist)}
                >
                  {artist.name}
                </button>
              ) : (
                <Link className={styles.artistOrigin} href={href}>
                  {artist.name}
                </Link>
              )}
            </h3>
            <p>
              {[
                showCity
                  ? (artist.origin?.cityName ?? artist.origin?.areaName)
                  : undefined,
                kind,
                artist.disambiguation,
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
              {onSelect && !artist.isDemo && (
                <Link href={href}>Открыть профиль</Link>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}
