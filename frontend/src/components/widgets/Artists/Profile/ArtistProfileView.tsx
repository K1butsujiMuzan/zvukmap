'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useCallback, useRef, useState } from 'react'

import { useCatalogPages } from '@/hooks/useCatalogPages'
import {
  getRecordings,
  getReleases,
} from '@/services/music-catalog/live-catalog-client'
import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type { CatalogProfile } from '@/shared/types/live-catalog'
import type { MusicTrack } from '@/shared/types/music-catalog'
import {
  artistCatalogUrl,
  artistProfileUrl,
  readArtistFilters,
} from '@/utils/artist-catalog-url'
import { cityMapUrl, cityPassportUrl } from '@/utils/city-urls'

import { ArtistArtwork } from '../ArtistArtwork'
import { ArtistRelease } from './ArtistRelease'
import {
  MediaPaging,
  ProfileOverview,
  ProfileReleases,
  ProfileTracks,
} from './ProfileMedia'

import styles from './ArtistProfile.module.scss'

const tabs = [
  { id: 'overview', label: 'Обзор' },
  { id: 'tracks', label: 'Композиции' },
  { id: 'albums', label: 'Альбомы' },
] as const
type Tab = (typeof tabs)[number]['id']

export function ArtistProfileView({
  profile,
  showCityMapLinks,
}: {
  profile: CatalogProfile
  showCityMapLinks: boolean
}) {
  const { artist, foundedYear } = profile
  const { origin } = artist
  const cityId = origin?.cityId
  const location = origin?.cityName ?? origin?.areaName ?? origin?.regionName
  const region =
    origin?.regionName !== location ? origin?.regionName : undefined
  const artistId = artist.id
  const loadTracks = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      getRecordings(artistId, cursor, signal),
    [artistId]
  )
  const loadReleases = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      getReleases(artistId, cursor, signal),
    [artistId]
  )
  const trackPages = useCatalogPages(loadTracks, profile.tracks)
  const releasePages = useCatalogPages(loadReleases, profile.releases)
  const tracks = trackPages.page?.items ?? []
  const releases = releasePages.page?.items ?? []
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
        <ArtistArtwork
          imageUrl={artist.imageUrl}
          attribution={artist.imageAttribution}
          className={styles.heroArt}
        />
        <div className={styles.heroInfo}>
          <p className={styles.muted}>
            {artist.kind ? ARTIST_KIND_LABELS[artist.kind] : 'Исполнитель'}
            {artist.disambiguation && ` · ${artist.disambiguation}`}
          </p>
          <h1 className={styles.artistName}>{artist.name}</h1>
          {location && (
            <p className={styles.origin}>
              {location}
              {region && ` · ${region}`}
            </p>
          )}
          {foundedYear !== undefined && (
            <p className={styles.muted}>
              {artist.kind === 'group'
                ? 'Год основания'
                : 'Начало деятельности'}{' '}
              · {foundedYear}
            </p>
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
          <span>Фрагмент · {playing.title}</span>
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
              tracks={trackPages.page ? tracks : null}
              releases={releasePages.page ? releases : null}
              tracksUrl={viewUrl('tracks')}
              albumsUrl={viewUrl('albums')}
              releaseUrl={openRelease}
              onPlay={playTrack}
            />
          )}
          {tab === 'tracks' && (
            <ProfileTracks
              tracks={trackPages.page ? tracks : null}
              onPlay={playTrack}
            >
              <MediaPaging {...trackPages} kind="tracks" />
            </ProfileTracks>
          )}
          {tab === 'albums' &&
            (requestedRelease ? (
              <ArtistRelease
                key={requestedRelease}
                artistId={artistId}
                groupId={requestedRelease}
                knownRelease={release}
                artistName={artist.name}
                backUrl={viewUrl('albums')}
                onPlay={playTrack}
              />
            ) : (
              <ProfileReleases
                releases={releasePages.page ? releases : null}
                releaseUrl={openRelease}
              >
                <MediaPaging {...releasePages} kind="releases" />
              </ProfileReleases>
            ))}
        </div>
        <aside className={styles.details} aria-label="Сведения об исполнителе">
          {location && (
            <section className={styles.panel}>
              <h2>Музыкальная география</h2>
              <p className={styles.origin}>{location}</p>
              {region && <p>{region}</p>}
              {cityId && (
                <div className={styles.geographyLinks}>
                  {showCityMapLinks && (
                    <>
                      <Link
                        className={styles.textLink}
                        href={cityPassportUrl(cityId)}
                      >
                        Музыкальный паспорт города →
                      </Link>
                      <Link
                        className={styles.textLink}
                        href={cityMapUrl(cityId)}
                      >
                        Показать на карте →
                      </Link>
                    </>
                  )}
                  <Link
                    className={styles.textLink}
                    href={artistCatalogUrl({ cityId })}
                  >
                    Исполнители города →
                  </Link>
                </div>
              )}
            </section>
          )}
          {(profile.aliases.length > 0 ||
            profile.members.length > 0 ||
            profile.groups.length > 0) && (
            <section className={styles.panel}>
              <h2>Об исполнителе</h2>
              {profile.aliases.length > 0 && (
                <p>Другие имена · {profile.aliases.join(', ')}</p>
              )}
              {profile.members.length > 0 && (
                <p>
                  Участники ·{' '}
                  {profile.members.map(({ name }) => name).join(', ')}
                </p>
              )}
              {profile.groups.length > 0 && (
                <p>
                  Группы · {profile.groups.map(({ name }) => name).join(', ')}
                </p>
              )}
            </section>
          )}
          {Boolean(artist.musicLinks?.length) && (
            <section className={styles.panel}>
              <h2>Слушать на платформе</h2>
              {artist.musicLinks?.map(({ label, url }) => (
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
          {!artist.listenUrl && sample && (
            <section className={styles.panel}>
              <h2>Слушать музыку</h2>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => playTrack(sample)}
              >
                ▶ Слушать фрагмент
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
        </aside>
      </div>
    </main>
  )
}
