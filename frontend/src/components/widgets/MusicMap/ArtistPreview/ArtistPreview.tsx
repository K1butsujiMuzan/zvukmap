import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import { getArtistProfile } from '@/services/music-catalog/get-artist-profile'
import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type {
  Artist,
  ArtistFilters,
  ArtistLink,
  ArtistProfile,
} from '@/shared/types/music-catalog'
import { artistProfileUrl } from '@/utils/artist-catalog-url'
import { formatTrackDuration } from '@/utils/catalog-metrics'

import { ArtistArtwork } from '../../Artists/ArtistArtwork'
import { MapIcon } from '../MapIcon'
import mapStyles from '../MusicMap.module.scss'
import styles from './ArtistPreview.module.scss'

type ProfileDetails =
  | { status: 'loading' | 'missing' | 'error' }
  | { status: 'ready'; profile: ArtistProfile }

export function ArtistPreview({
  artist,
  filters,
  backLabel,
  onBack,
  onClose,
  onShowCity,
  onSelectGenre,
}: {
  artist: Artist
  filters: ArtistFilters
  backLabel: string
  onBack: () => void
  onClose: () => void
  onShowCity: () => void
  onSelectGenre: (genreId: string) => void
}) {
  const [details, setDetails] = useState<ProfileDetails>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    let active = true
    getArtistProfile(artist.id)
      .then((profile) => {
        if (active) {
          setDetails(
            profile ? { status: 'ready', profile } : { status: 'missing' }
          )
        }
      })
      .catch(() => {
        if (active) setDetails({ status: 'error' })
      })

    return () => {
      active = false
    }
  }, [artist.id, attempt])

  const profile = details.status === 'ready' ? details.profile : undefined
  const info = profile?.artist ?? artist
  const profileUrl = artistProfileUrl(artist.id, filters)
  const tracksUrl = artistProfileUrl(artist.id, filters, 'tracks')
  const biography = profile?.bio?.[0]
  const { cityName, regionName } = info.origin

  return (
    <aside
      ref={panel}
      className={`${mapStyles.results} ${styles.preview}`}
      aria-label="Предпросмотр исполнителя"
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
      }}
    >
      <header className={styles.actions}>
        <button type="button" className={styles.textButton} onClick={onBack}>
          <MapIcon name="back" />
          {backLabel}
        </button>
        <button
          type="button"
          className={mapStyles.close}
          aria-label="Закрыть предпросмотр"
          onClick={onClose}
        >
          <MapIcon name="close" />
        </button>
      </header>

      <ArtistArtwork imageUrl={info.imageUrl} className={styles.cover} />
      <div className={styles.identity}>
        <p className={mapStyles.placeKind}>{ARTIST_KIND_LABELS[info.kind]}</p>
        <h1 className={mapStyles.placeName}>{info.name}</h1>
        <button
          type="button"
          className={styles.textButton}
          onClick={onShowCity}
        >
          <MapIcon name="location" />
          {[cityName, regionName !== cityName && regionName]
            .filter(Boolean)
            .join(' · ')}
        </button>
        {profile?.foundedYear && <p>Год основания · {profile.foundedYear}</p>}
        {info.genres.length > 0 && (
          <ul className={styles.genres} aria-label="Жанры">
            {info.genres.map(({ id, name }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={id === filters.genreId}
                  onClick={() => onSelectGenre(id)}
                >
                  {name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {details.status === 'loading' && (
        <p className={styles.muted} role="status">
          Загружаем профиль…
        </p>
      )}
      {details.status === 'error' && (
        <div className={styles.section}>
          <p className={styles.muted} role="status">
            Не удалось загрузить профиль.
          </p>
          <button
            type="button"
            className={styles.textButton}
            onClick={() => {
              setDetails({ status: 'loading' })
              setAttempt((current) => current + 1)
            }}
          >
            Повторить
          </button>
        </div>
      )}
      {details.status === 'missing' && (
        <p className={styles.muted} role="status">
          Подробный профиль недоступен.
        </p>
      )}
      {biography && (
        <section className={styles.section}>
          <h2>Об исполнителе</h2>
          <p className={styles.bio}>{biography}</p>
          <Link className={mapStyles.catalogLink} href={profileUrl}>
            Подробнее →
          </Link>
        </section>
      )}
      {profile && (
        <section className={styles.section}>
          <div className={styles.sectionHeading}>
            <h2>Композиции</h2>
            {profile.tracks.length > 0 && (
              <Link className={mapStyles.catalogLink} href={tracksUrl}>
                Все треки →
              </Link>
            )}
          </div>
          {profile.tracks.length > 0 ? (
            <ul className={styles.tracks}>
              {profile.tracks.slice(0, 3).map((track) => (
                <li key={track.id}>
                  {track.listenUrl ? (
                    <a href={track.listenUrl} target="_blank" rel="noreferrer">
                      {track.title} <MapIcon name="external" />
                    </a>
                  ) : track.previewUrl ? (
                    <Link href={tracksUrl}>{track.title}</Link>
                  ) : (
                    <span>{track.title}</span>
                  )}
                  <span className={styles.duration}>
                    {formatTrackDuration(track.durationSeconds)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.muted}>Композиции пока не добавлены.</p>
          )}
        </section>
      )}

      {info.listenUrl && (
        <ExternalLinks
          title="Слушать на платформе"
          links={[
            {
              label: info.listenLabel || 'Слушать музыку',
              url: info.listenUrl,
            },
          ]}
        />
      )}
      <ExternalLinks title="Социальные сети" links={info.socialLinks} />
      <ExternalLinks title="Сотрудничество" links={info.professionalContacts} />

      {details.status !== 'missing' && (
        <Link className={styles.profileLink} href={profileUrl}>
          Открыть профиль исполнителя →
        </Link>
      )}
      {info.isDemo && <p className={styles.muted}>Демонстрационные данные</p>}
    </aside>
  )
}

function ExternalLinks({
  title,
  links,
}: {
  title: string
  links?: readonly ArtistLink[]
}) {
  if (!links?.length) return null

  return (
    <section className={styles.section}>
      <h2>{title}</h2>
      <ul className={styles.links}>
        {links.map(({ label, url }) => (
          <li key={url}>
            <a href={url} target="_blank" rel="noreferrer">
              {label} <MapIcon name="external" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
