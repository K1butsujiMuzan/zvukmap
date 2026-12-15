'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'

import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type { ArtistProfile, MusicTrack } from '@/shared/types/music-catalog'
import {
  artistCatalogUrl,
  artistProfileUrl,
  readArtistFilters,
} from '@/utils/artist-catalog-url'
import { cityMapUrl, cityPassportUrl } from '@/utils/city-urls'

import { ArtistArtwork } from '../ArtistArtwork'
import {
  ProfileOverview,
  ProfileReleases,
  ProfileTracks,
  ReleaseDetail,
} from './ProfileMedia'

import styles from './ArtistProfile.module.scss'

const tabs = [
  { id: 'overview', label: 'Обзор' },
  { id: 'tracks', label: 'Композиции' },
  { id: 'albums', label: 'Альбомы' },
] as const
type Tab = (typeof tabs)[number]['id']

export function ArtistProfileView({ profile }: { profile: ArtistProfile }) {
  const { artist, foundedYear, tracks, releases } = profile
  const params = useSearchParams()
  const tab = tabs.find(({ id }) => id === params.get('tab'))?.id ?? 'overview'
  const requestedRelease = tab === 'albums' ? params.get('release') : null
  const release = releases.find(({ id }) => id === requestedRelease)
  const filters = readArtistFilters(params)
  const profileUrl = artistProfileUrl(artist.id, filters)
  const [playing, setPlaying] = useState<MusicTrack>()
  const audio = useRef<HTMLAudioElement>(null)

  function viewUrl(next: Tab, releaseId?: string) {
    const [path, query] = profileUrl.split('?')
    const params = new URLSearchParams(query)
    if (next !== 'overview') params.set('tab', next)
    if (releaseId) params.set('release', releaseId)
    const search = params.toString()
    return search ? `${path}?${search}` : path
  }

  function playTrack(track: MusicTrack) {
    if (playing?.id === track.id && audio.current) {
      audio.current.currentTime = 0
      void audio.current.play().catch(() => undefined)
    } else {
      setPlaying(track)
    }
  }

  const sample = tracks.find((track) => track.previewUrl)
  const contact = artist.professionalContacts?.[0]
  const openRelease = (id: string) => viewUrl('albums', id)

  return (
    <main className={styles.profile}>
      <Link href={artistCatalogUrl(filters)} className={styles.textLink}>
        ← К исполнителям
      </Link>
      <header className={styles.hero}>
        <ArtistArtwork imageUrl={artist.imageUrl} className={styles.heroArt} />
        <div className={styles.heroInfo}>
          <p className={styles.muted}>{ARTIST_KIND_LABELS[artist.kind]}</p>
          <h1 className={styles.artistName}>{artist.name}</h1>
          <p className={styles.origin}>
            {artist.origin.cityName}
            {artist.origin.regionName &&
              artist.origin.regionName !== artist.origin.cityName &&
              ` · ${artist.origin.regionName}`}
          </p>
          {foundedYear && (
            <p className={styles.muted}>Год основания · {foundedYear}</p>
          )}
          {artist.genres.length > 0 && (
            <ul className={styles.genres} aria-label="Жанры">
              {artist.genres.map((genre) => (
                <li key={genre.id}>{genre.name}</li>
              ))}
            </ul>
          )}
          {(artist.listenUrl || sample || contact) && (
            <div className={styles.actions}>
              {artist.listenUrl ? (
                <a
                  className={styles.primary}
                  href={artist.listenUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  ▶ Слушать музыку ↗
                </a>
              ) : (
                sample && (
                  <button
                    type="button"
                    className={styles.primary}
                    onClick={() => playTrack(sample)}
                  >
                    ▶ Слушать фрагмент
                  </button>
                )
              )}
              {contact && (
                <a
                  className={styles.secondary}
                  href={contact.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Связаться с исполнителем ↗
                </a>
              )}
            </div>
          )}
        </div>
      </header>

      <nav className={styles.tabs} aria-label="Разделы профиля">
        {tabs.map(({ id, label }) => (
          <Link
            key={id}
            href={viewUrl(id)}
            scroll={false}
            aria-current={tab === id ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>

      {playing?.previewUrl && (
        <div className={styles.player}>
          <span>Демо-фрагмент · {playing.title}</span>
          <audio
            key={playing.id}
            controls
            autoPlay
            ref={audio}
            src={playing.previewUrl}
            aria-label={`Фрагмент «${playing.title}»`}
          />
          <button
            type="button"
            className={styles.secondary}
            aria-label="Закрыть плеер"
            onClick={() => setPlaying(undefined)}
          >
            ×
          </button>
        </div>
      )}

      <div className={styles.columns}>
        <div className={styles.media}>
          {tab === 'overview' && (
            <ProfileOverview
              profile={profile}
              tracksUrl={viewUrl('tracks')}
              albumsUrl={viewUrl('albums')}
              releaseUrl={openRelease}
              onPlay={playTrack}
            />
          )}
          {tab === 'tracks' && (
            <ProfileTracks
              tracks={tracks}
              releases={releases}
              onPlay={playTrack}
            />
          )}
          {tab === 'albums' &&
            (release ? (
              <ReleaseDetail
                release={release}
                artistName={artist.name}
                tracks={tracks.filter(
                  (track) => track.releaseId === release.id
                )}
                backUrl={viewUrl('albums')}
                onPlay={playTrack}
              />
            ) : (
              <ProfileReleases
                releases={releases}
                tracks={tracks}
                releaseUrl={openRelease}
              />
            ))}
        </div>
        <aside className={styles.details} aria-label="Сведения об исполнителе">
          <section className={styles.panel}>
            <h2>Музыкальная география</h2>
            <p className={styles.origin}>{artist.origin.cityName}</p>
            {artist.origin.regionName &&
              artist.origin.regionName !== artist.origin.cityName && (
                <p>{artist.origin.regionName}</p>
              )}
            <div className={styles.geographyLinks}>
              <Link
                className={styles.textLink}
                href={cityPassportUrl(artist.origin.cityId, filters.genreId)}
              >
                Музыкальный паспорт города →
              </Link>
              <Link
                className={styles.textLink}
                href={cityMapUrl(artist.origin.cityId)}
              >
                Показать на карте →
              </Link>
              <Link
                className={styles.textLink}
                href={artistCatalogUrl({ cityId: artist.origin.cityId })}
              >
                Исполнители города →
              </Link>
            </div>
          </section>
          {artist.listenUrl && (
            <section className={styles.panel}>
              <h2>Слушать на платформе</h2>
              <a
                className={styles.secondary}
                href={artist.listenUrl}
                target="_blank"
                rel="noreferrer"
              >
                {artist.listenLabel || 'Музыкальная платформа'} ↗
              </a>
            </section>
          )}
          {!artist.listenUrl && sample && (
            <section className={styles.panel}>
              <h2>Слушать музыку</h2>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => playTrack(sample)}
              >
                ▶ Демо-фрагмент
              </button>
            </section>
          )}
          {Boolean(artist.socialLinks?.length) && (
            <section className={styles.panel}>
              <h2>Социальные сети</h2>
              <div className={styles.actions}>
                {artist.socialLinks?.map(({ label, url }) => (
                  <a
                    key={url}
                    className={styles.secondary}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {label} ↗
                  </a>
                ))}
              </div>
            </section>
          )}
          {Boolean(artist.professionalContacts?.length) && (
            <section className={styles.panel}>
              <h2>Сотрудничество</h2>
              {artist.professionalContacts?.map(({ label, url }) => (
                <a
                  key={url}
                  className={styles.secondary}
                  href={url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {label} ↗
                </a>
              ))}
            </section>
          )}
          {artist.profileUrl && (
            <a
              className={styles.textLink}
              href={artist.profileUrl}
              target="_blank"
              rel="noreferrer"
            >
              Сайт исполнителя ↗
            </a>
          )}
          {artist.isDemo && (
            <p className={styles.muted}>Демонстрационные данные исполнителя</p>
          )}
        </aside>
      </div>
    </main>
  )
}
