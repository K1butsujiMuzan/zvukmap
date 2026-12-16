import Link from 'next/link'

import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type { Artist, ArtistFilters } from '@/shared/types/music-catalog'
import { artistProfileUrl } from '@/utils/artist-catalog-url'
import { formatCount } from '@/utils/catalog-metrics'

import { ArtistArtwork } from '../Artists/ArtistArtwork'
import { MapIcon } from '../MusicMap/MapIcon'
import type { TourCity } from './tour-geography'

import styles from './Tours.module.scss'

export function TourPartners({
  route,
  artists,
  query,
  filters,
  onQueryChange,
  onShowRoute,
}: {
  route: readonly TourCity[]
  artists: readonly Artist[]
  query: string
  filters: ArtistFilters
  onQueryChange: (query: string) => void
  onShowRoute: () => void
}) {
  const grouped = new Map<string, Artist[]>()
  for (const artist of artists) {
    const cityArtists = grouped.get(artist.origin.cityId)
    if (cityArtists) cityArtists.push(artist)
    else grouped.set(artist.origin.cityId, [artist])
  }
  const firstGroup = route.find(({ id }) => grouped.has(id))?.id

  return (
    <div className={styles.partners}>
      <div className={styles.heading}>
        <h2>Потенциальные партнёры</h2>
        <button
          type="button"
          className={styles.textButton}
          onClick={onShowRoute}
        >
          Изменить маршрут →
        </button>
      </div>
      {route.length > 0 ? (
        <>
          <label className={styles.search}>
            <span className="visually-hidden">
              Найти исполнителя в маршруте
            </span>
            <MapIcon name="search" />
            <input
              type="search"
              value={query}
              placeholder="Найти исполнителя"
              onChange={(event) => onQueryChange(event.target.value)}
            />
          </label>
          <p className={styles.muted} role="status">
            Найдено исполнителей — {formatCount(artists.length)}
          </p>
          {artists.length ? (
            <div className={styles.partnerGroups}>
              {route.map((city, index) => {
                const matches = grouped.get(city.id)
                if (!matches?.length) return null
                return (
                  <details
                    key={city.id}
                    className={styles.partnerGroup}
                    open={city.id === firstGroup}
                  >
                    <summary>
                      <span className={styles.sequence} aria-hidden="true">
                        {index + 1}
                      </span>
                      <strong>{city.name}</strong>
                      <span className={styles.muted}>
                        Найдено · {formatCount(matches.length)}
                      </span>
                    </summary>
                    <ul>
                      {matches.map((artist) => (
                        <li key={artist.id}>
                          <PartnerCard
                            artist={artist}
                            genreId={filters.genreId}
                          />
                        </li>
                      ))}
                    </ul>
                  </details>
                )
              })}
            </div>
          ) : (
            <p className={styles.empty}>
              В выбранных городах нет исполнителей по этим условиям.
            </p>
          )}
        </>
      ) : (
        <p className={styles.empty}>
          Добавьте в маршрут хотя бы один город, чтобы найти местных
          исполнителей.
        </p>
      )}
    </div>
  )
}

function PartnerCard({
  artist,
  genreId,
}: {
  artist: Artist
  genreId?: string
}) {
  const contact = artist.professionalContacts?.[0]
  return (
    <article className={styles.partnerCard}>
      <ArtistArtwork className={styles.partnerArt} imageUrl={artist.imageUrl} />
      <div className={styles.partnerInfo}>
        <h3>{artist.name}</h3>
        <p className={styles.muted}>{ARTIST_KIND_LABELS[artist.kind]}</p>
        {artist.genres.length > 0 && (
          <ul className={styles.genres} aria-label="Жанры">
            {artist.genres.map(({ id, name }) => (
              <li key={id}>{name}</li>
            ))}
          </ul>
        )}
        <div className={styles.partnerLinks}>
          {!artist.isDemo && (
            <Link
              className={styles.textLink}
              href={artistProfileUrl(artist.id, {
                cityId: artist.origin.cityId,
                genreId,
              })}
            >
              Профиль →
            </Link>
          )}
          {artist.listenUrl && (
            <a
              className={styles.textLink}
              href={artist.listenUrl}
              target="_blank"
              rel="noreferrer"
            >
              Слушать ↗
            </a>
          )}
          {contact && (
            <a
              className={styles.textLink}
              href={contact.url}
              target="_blank"
              rel="noreferrer"
            >
              Связаться ↗
            </a>
          )}
        </div>
      </div>
    </article>
  )
}
