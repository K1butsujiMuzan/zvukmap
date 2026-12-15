import Link from 'next/link'
import { useState } from 'react'

import type {
  ArtistProfile,
  MusicRelease,
  MusicTrack,
} from '@/shared/types/music-catalog'
import { normalizeSearch } from '@/utils/normalize-search'

import { ArtistArtwork } from '../ArtistArtwork'
import styles from './ArtistProfile.module.scss'

const releaseKinds = { album: 'Альбом', single: 'Сингл', ep: 'Мини-альбом' }
const dateOrder = (a: MusicRelease, b: MusicRelease) => b.year - a.year
type TrackAction = { onPlay: (track: MusicTrack) => void }

export function ProfileOverview({
  profile,
  tracksUrl,
  albumsUrl,
  releaseUrl,
  onPlay,
}: {
  profile: ArtistProfile
  tracksUrl: string
  albumsUrl: string
  releaseUrl: (id: string) => string
} & TrackAction) {
  const { bio, tracks, releases } = profile
  const [bioExpanded, setBioExpanded] = useState(false)

  return (
    <>
      <section className={styles.panel}>
        <h2>Об исполнителе</h2>
        {bio?.length ? (
          <>
            {(bioExpanded ? bio : bio.slice(0, 1)).map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
            {bio.length > 1 && (
              <button
                type="button"
                className={styles.textLink}
                aria-expanded={bioExpanded}
                onClick={() => setBioExpanded((current) => !current)}
              >
                {bioExpanded ? 'Свернуть' : 'Читать полностью →'}
              </button>
            )}
          </>
        ) : (
          <p className={styles.muted}>Описание пока не добавлено.</p>
        )}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2>Композиции</h2>
          {tracks.length > 0 && (
            <Link className={styles.textLink} href={tracksUrl} scroll={false}>
              Все композиции →
            </Link>
          )}
        </div>
        <TrackTable
          tracks={tracks.slice(0, 3)}
          releases={releases}
          onPlay={onPlay}
        />
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2>Последние релизы</h2>
          {releases.length > 0 && (
            <Link className={styles.textLink} href={albumsUrl} scroll={false}>
              Все альбомы →
            </Link>
          )}
        </div>
        {releases.length ? (
          <ReleaseGrid
            releases={[...releases].sort(dateOrder).slice(0, 3)}
            tracks={tracks}
            releaseUrl={releaseUrl}
          />
        ) : (
          <p className={styles.muted}>Релизы пока не добавлены.</p>
        )}
      </section>
    </>
  )
}

export function ProfileTracks({
  tracks,
  releases,
  onPlay,
}: {
  tracks: readonly MusicTrack[]
  releases: readonly MusicRelease[]
} & TrackAction) {
  const [query, setQuery] = useState('')
  const [releaseId, setReleaseId] = useState('')
  const [sort, setSort] = useState('date')
  const [limit, setLimit] = useState(8)
  const years = new Map(releases.map((release) => [release.id, release.year]))
  const normalized = normalizeSearch(query)
  const matches = tracks.filter(
    (track) =>
      (!releaseId || track.releaseId === releaseId) &&
      normalizeSearch(track.title).includes(normalized)
  )
  matches.sort((a, b) => {
    if (sort === 'duration') return a.durationSeconds - b.durationSeconds
    if (sort === 'title') return a.title.localeCompare(b.title, 'ru')
    return (
      (years.get(b.releaseId ?? '') ?? 0) - (years.get(a.releaseId ?? '') ?? 0)
    )
  })

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2>Композиции</h2>
        <span role="status">Найдено — {matches.length}</span>
      </div>
      {tracks.length > 0 && (
        <div className={styles.mediaFilters}>
          <input
            type="search"
            aria-label="Найти композицию"
            placeholder="Найти композицию"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setLimit(8)
            }}
          />
          <select
            aria-label="Релиз композиции"
            value={releaseId}
            onChange={(event) => {
              setReleaseId(event.target.value)
              setLimit(8)
            }}
          >
            <option value="">Все релизы</option>
            {releases.map(({ id, title }) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
          <select
            aria-label="Сортировка композиций"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value)
              setLimit(8)
            }}
          >
            <option value="date">По дате выпуска</option>
            <option value="title">По названию</option>
            <option value="duration">По длительности</option>
          </select>
        </div>
      )}
      <TrackTable
        tracks={matches.slice(0, limit)}
        releases={releases}
        onPlay={onPlay}
        emptyMessage={
          tracks.length ? 'Композиции по этим условиям не найдены.' : undefined
        }
      />
      {matches.length > limit && (
        <button
          type="button"
          className={`${styles.secondary} ${styles.more}`}
          onClick={() => setLimit((current) => current + 8)}
        >
          Показать ещё
        </button>
      )}
    </section>
  )
}

export function ProfileReleases({
  releases,
  tracks,
  releaseUrl,
}: {
  releases: readonly MusicRelease[]
  tracks: readonly MusicTrack[]
  releaseUrl: (id: string) => string
}) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [sort, setSort] = useState('new')
  const normalized = normalizeSearch(query)
  const matches = releases.filter(
    (release) =>
      (!kind || release.type === kind) &&
      normalizeSearch(release.title).includes(normalized)
  )
  matches.sort((a, b) => (sort === 'old' ? dateOrder(b, a) : dateOrder(a, b)))

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2>Дискография</h2>
        <span role="status">Релизов — {matches.length}</span>
      </div>
      {releases.length > 0 && (
        <div className={styles.mediaFilters}>
          <input
            type="search"
            aria-label="Найти релиз"
            placeholder="Найти релиз"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <select
            aria-label="Тип релиза"
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="">Все релизы</option>
            {Object.entries(releaseKinds).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Сортировка релизов"
            value={sort}
            onChange={(event) => setSort(event.target.value)}
          >
            <option value="new">Сначала новые</option>
            <option value="old">Сначала старые</option>
          </select>
        </div>
      )}
      {matches.length ? (
        <ReleaseGrid
          releases={matches}
          tracks={tracks}
          releaseUrl={releaseUrl}
        />
      ) : (
        <p className={styles.muted}>
          {releases.length
            ? 'Релизы по этим условиям не найдены.'
            : 'Релизы пока не добавлены.'}
        </p>
      )}
    </section>
  )
}

export function ReleaseDetail({
  release,
  tracks,
  artistName,
  backUrl,
  onPlay,
}: {
  release: MusicRelease
  tracks: readonly MusicTrack[]
  artistName: string
  backUrl: string
} & TrackAction) {
  const sample = tracks.find((track) => track.previewUrl)
  return (
    <section className={styles.panel}>
      <Link href={backUrl} className={styles.textLink} scroll={false}>
        ← К дискографии
      </Link>
      <div className={styles.releaseHero}>
        <ArtistArtwork
          imageUrl={release.imageUrl}
          className={styles.albumCover}
        />
        <div>
          <p className={styles.muted}>{releaseKinds[release.type]}</p>
          <h2>{release.title}</h2>
          <p>
            {artistName} · {release.year}
          </p>
          <div className={styles.actions}>
            {release.listenUrl ? (
              <a
                className={styles.primary}
                href={release.listenUrl}
                target="_blank"
                rel="noreferrer"
              >
                Слушать релиз ↗
              </a>
            ) : (
              sample && (
                <button
                  type="button"
                  className={styles.primary}
                  onClick={() => onPlay(sample)}
                >
                  ▶ Слушать фрагмент
                </button>
              )
            )}
            {release.sourceUrl && (
              <a
                className={styles.secondary}
                href={release.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Релиз на сайте ↗
              </a>
            )}
          </div>
        </div>
      </div>
      <div className={styles.panelHeader}>
        <h2>Композиции релиза</h2>
        <span>Треков — {tracks.length}</span>
      </div>
      <TrackTable tracks={tracks} onPlay={onPlay} />
    </section>
  )
}

function ReleaseGrid({
  releases,
  tracks,
  releaseUrl,
}: {
  releases: readonly MusicRelease[]
  tracks: readonly MusicTrack[]
  releaseUrl: (id: string) => string
}) {
  const counts = new Map<string, number>()
  for (const { releaseId } of tracks) {
    if (releaseId) counts.set(releaseId, (counts.get(releaseId) ?? 0) + 1)
  }
  return (
    <ul className={styles.releaseGrid}>
      {releases.map((release) => (
        <li key={release.id} className={styles.releaseCard}>
          <ArtistArtwork
            imageUrl={release.imageUrl}
            className={styles.albumCover}
          />
          <div>
            <h3>{release.title}</h3>
            <p>
              {releaseKinds[release.type]} · {release.year}
            </p>
            <p>Треков — {counts.get(release.id) ?? 0}</p>
          </div>
          <Link
            className={styles.secondary}
            href={releaseUrl(release.id)}
            scroll={false}
            aria-label={`Открыть релиз «${release.title}»`}
          >
            Открыть релиз →
          </Link>
        </li>
      ))}
    </ul>
  )
}

function TrackTable({
  tracks,
  releases,
  onPlay,
  emptyMessage = 'Композиции пока не добавлены.',
}: {
  tracks: readonly MusicTrack[]
  releases?: readonly MusicRelease[]
  emptyMessage?: string
} & TrackAction) {
  if (!tracks.length) return <p className={styles.muted}>{emptyMessage}</p>
  const albums = new Map(releases?.map((release) => [release.id, release]))
  return (
    <div className={styles.trackViewport}>
      <table className={styles.trackTable}>
        <thead>
          <tr>
            <th scope="col">№</th>
            <th scope="col">Композиция</th>
            {releases && <th scope="col">Релиз</th>}
            <th scope="col">
              <span aria-label="Длительность">Время</span>
            </th>
            <th scope="col">
              <span className="visually-hidden">Прослушивание</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tracks.map((track, index) => {
            const release = albums.get(track.releaseId ?? '')
            return (
              <tr key={track.id}>
                <td>{index + 1}</td>
                <th scope="row">
                  <span className={styles.trackName}>
                    {release?.imageUrl && (
                      <ArtistArtwork
                        imageUrl={release.imageUrl}
                        className={styles.trackCover}
                      />
                    )}
                    {track.title}
                  </span>
                </th>
                {releases && <td>{release?.title ?? '—'}</td>}
                <td>
                  {Math.floor(track.durationSeconds / 60)}:
                  {String(track.durationSeconds % 60).padStart(2, '0')}
                </td>
                <td>
                  {track.listenUrl ? (
                    <a
                      className={styles.textLink}
                      href={track.listenUrl}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={`Слушать «${track.title}»`}
                    >
                      ↗
                    </a>
                  ) : (
                    track.previewUrl && (
                      <button
                        className={styles.textLink}
                        type="button"
                        onClick={() => onPlay(track)}
                        aria-label={`Слушать фрагмент «${track.title}»`}
                      >
                        ▶
                      </button>
                    )
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
