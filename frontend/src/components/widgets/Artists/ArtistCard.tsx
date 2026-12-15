import Link from 'next/link'

import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type { Artist } from '@/shared/types/music-catalog'

import { ArtistArtwork } from './ArtistArtwork'
import styles from './Artists.module.scss'

export function ArtistCard({
  artist,
  href,
  compact = false,
}: {
  artist: Artist
  href: string
  compact?: boolean
}) {
  const Heading = compact ? 'h3' : 'h2'

  return (
    <article className={styles.card} data-compact={compact || undefined}>
      <ArtistArtwork imageUrl={artist.imageUrl} className={styles.cover} />
      <div className={styles.cardBody}>
        <Heading className={styles.name}>{artist.name}</Heading>
        <p className={styles.artistType}>{ARTIST_KIND_LABELS[artist.kind]}</p>
        <p className={styles.origin}>
          {artist.origin.cityName}
          {artist.origin.regionName &&
          artist.origin.regionName !== artist.origin.cityName
            ? ` · ${artist.origin.regionName}`
            : ''}
        </p>
        {artist.genres.length > 0 && (
          <ul className={styles.genres} aria-label="Жанры">
            {artist.genres.map((genre) => (
              <li key={genre.id}>{genre.name}</li>
            ))}
          </ul>
        )}
        <div className={styles.cardLinks}>
          <div className={styles.externalLinks}>
            {artist.listenUrl && (
              <a
                className={styles.listen}
                href={artist.listenUrl}
                target="_blank"
                rel="noreferrer"
                aria-label={`Слушать «${artist.name}»`}
                title="Слушать"
              >
                ▶
              </a>
            )}
            {artist.socialLinks?.map(({ label, url }) => (
              <a
                key={url}
                className={styles.listen}
                href={url}
                target="_blank"
                rel="noreferrer"
                aria-label={`${artist.name} в ${label}`}
                title={label}
              >
                {label === 'Telegram' ? 'TG' : label}
              </a>
            ))}
          </div>
          <Link
            className={styles.profileLink}
            href={href}
            aria-label={`Открыть профиль «${artist.name}»`}
          >
            Открыть профиль →
          </Link>
        </div>
      </div>
    </article>
  )
}
