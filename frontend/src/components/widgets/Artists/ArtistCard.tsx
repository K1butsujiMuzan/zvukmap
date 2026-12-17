import Link from 'next/link'

import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type { CatalogArtist } from '@/shared/types/live-catalog'

import { ArtistArtwork } from './ArtistArtwork'
import styles from './Artists.module.scss'

export function ArtistCard({
  artist,
  href,
  compact = false,
}: {
  artist: CatalogArtist
  href: string
  compact?: boolean
}) {
  const Heading = compact ? 'h3' : 'h2'
  const { origin } = artist
  const location = origin?.cityName ?? origin?.areaName ?? origin?.regionName
  const artistLabel = artist.disambiguation
    ? `${artist.name} (${artist.disambiguation})`
    : artist.name

  return (
    <article className={styles.card} data-compact={compact || undefined}>
      <ArtistArtwork
        imageUrl={artist.imageUrl}
        attribution={artist.imageAttribution}
        className={styles.cover}
      />
      <div className={styles.cardBody}>
        <Heading className={styles.name}>{artist.name}</Heading>
        <p className={styles.artistType}>
          {artist.kind ? ARTIST_KIND_LABELS[artist.kind] : 'Исполнитель'}
          {artist.disambiguation && ` · ${artist.disambiguation}`}
        </p>
        {location && (
          <p className={styles.origin}>
            {location}
            {origin?.regionName &&
              origin.regionName !== location &&
              ` · ${origin.regionName}`}
          </p>
        )}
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
                aria-label={`Слушать «${artistLabel}»`}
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
                aria-label={`${artistLabel} в ${label}`}
                title={label}
              >
                {label === 'Telegram' ? 'TG' : label}
              </a>
            ))}
          </div>
          {!artist.isDemo && (
            <Link
              className={styles.profileLink}
              href={href}
              aria-label={`Открыть профиль «${artistLabel}»`}
            >
              Открыть профиль →
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}
