import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

import {
  Skeleton,
  SkeletonRows,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'
import { getArtistProfile } from '@/services/music-catalog/get-artist-profile'
import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type {
  CatalogArtist,
  CatalogArtistPreview,
} from '@/shared/types/live-catalog'
import type { MapPlace } from '@/shared/types/map-place'
import type {
  ArtistFilters,
  ArtistLink,
  MusicGenre,
} from '@/shared/types/music-catalog'
import { artistCatalogUrl, artistProfileUrl } from '@/utils/artist-catalog-url'
import { formatTrackDuration } from '@/utils/catalog-metrics'

import { ArtistArtwork } from '../../Artists/ArtistArtwork'
import { MapIcon } from '../MapIcon'
import mapStyles from '../MusicMap.module.scss'
import styles from './ArtistPreview.module.scss'

type ProfileDetails =
  | { status: 'loading' | 'missing' | 'error' }
  | {
      status: 'ready'
      profile: CatalogArtistPreview & { bio?: readonly string[] }
    }

type PreviewLoader = (
  id: string,
  signal: AbortSignal
) => Promise<(CatalogArtistPreview & { bio?: readonly string[] }) | undefined>

export function ArtistPreview({
  artist,
  filters,
  backLabel,
  onBack,
  onClose,
  onShowCity,
  onSelectGenre,
  loadProfile = getArtistProfile,
}: {
  artist: CatalogArtist
  filters: ArtistFilters
  backLabel: string
  onBack: () => void
  onClose: () => void
  onShowCity: (city: Extract<MapPlace, { kind: 'city' }>) => void
  onSelectGenre?: (genre: MusicGenre) => void
  loadProfile?: PreviewLoader
}) {
  const [details, setDetails] = useState<ProfileDetails>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const panel = useRef<HTMLElement>(null)

  useEffect(() => {
    panel.current?.focus({ preventScroll: true })
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadProfile(artist.id, controller.signal)
      .then((profile) => {
        if (!controller.signal.aborted) {
          setDetails(
            profile ? { status: 'ready', profile } : { status: 'missing' }
          )
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setDetails({ status: 'error' })
      })

    return () => controller.abort()
  }, [artist.id, attempt, loadProfile])

  const profile = details.status === 'ready' ? details.profile : undefined
  const info = profile?.artist ?? artist
  const disambiguation = info.disambiguation ?? artist.disambiguation
  const profileUrl = artistProfileUrl(artist.id, filters)
  const tracksUrl = artistProfileUrl(artist.id, filters, 'tracks')
  const biography = profile?.bio?.[0]
  const { cityId, cityName, regionId, regionName, countryCode, areaName } =
    info.origin ?? {}
  const city =
    cityId && cityName && countryCode
      ? {
          kind: 'city' as const,
          id: cityId,
          name: cityName,
          regionId,
          countryCode,
        }
      : undefined
  const location = cityName ?? areaName ?? regionName
  const locationLabel = [location, regionName !== location && regionName]
    .filter(Boolean)
    .join(' · ')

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

      <ArtistArtwork
        imageUrl={info.imageUrl}
        attribution={info.imageAttribution}
        className={styles.cover}
      />
      <div className={styles.identity}>
        <p className={mapStyles.placeKind}>
          {info.kind ? ARTIST_KIND_LABELS[info.kind] : 'Исполнитель'}
          {disambiguation && ` · ${disambiguation}`}
        </p>
        <h1 className={mapStyles.placeName}>{info.name}</h1>
        {city ? (
          <button
            type="button"
            className={styles.textButton}
            onClick={() => onShowCity(city)}
          >
            <MapIcon name="location" />
            {locationLabel}
          </button>
        ) : (
          locationLabel && <p>{locationLabel}</p>
        )}
        {profile?.foundedYear !== undefined && (
          <p>
            {info.kind === 'group' ? 'Год основания' : 'Начало деятельности'} ·{' '}
            {profile.foundedYear}
          </p>
        )}
        {info.genres.length > 0 && (
          <ul className={styles.genres} aria-label="Жанры">
            {info.genres.map(({ id, name }) => (
              <li key={id}>
                {onSelectGenre ? (
                  <button
                    type="button"
                    aria-pressed={id === filters.genreId}
                    onClick={() => onSelectGenre({ id, name })}
                  >
                    {name}
                  </button>
                ) : (
                  <Link href={artistCatalogUrl({ ...filters, genreId: id })}>
                    {name}
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {details.status === 'loading' && (
        <SkeletonStatus className={styles.section} label="Загружаем профиль…">
          <Skeleton width="49%" height={20} />
          <SkeletonRows height={36} />
          <Skeleton width="71%" height={38} />
        </SkeletonStatus>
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
          {!info.isDemo && (
            <Link className={mapStyles.catalogLink} href={profileUrl}>
              Подробнее →
            </Link>
          )}
        </section>
      )}
      {profile && (
        <section className={styles.section}>
          <div className={styles.sectionHeading}>
            <h2>Композиции</h2>
            {!info.isDemo && Boolean(profile.tracks?.length) && (
              <Link className={mapStyles.catalogLink} href={tracksUrl}>
                Все треки →
              </Link>
            )}
          </div>
          {profile.tracks?.length ? (
            <ul className={styles.tracks}>
              {profile.tracks.slice(0, 3).map((track) => (
                <li key={track.id}>
                  {track.listenUrl ? (
                    <a href={track.listenUrl} target="_blank" rel="noreferrer">
                      {track.title} <MapIcon name="external" />
                    </a>
                  ) : track.previewUrl ? (
                    info.isDemo ? (
                      <a
                        href={track.previewUrl}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {track.title}
                      </a>
                    ) : (
                      <Link href={tracksUrl}>{track.title}</Link>
                    )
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
            <p className={styles.muted}>
              {profile.tracks === null
                ? 'Не удалось загрузить композиции.'
                : 'Композиции пока не добавлены.'}
            </p>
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

      {!info.isDemo && (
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
