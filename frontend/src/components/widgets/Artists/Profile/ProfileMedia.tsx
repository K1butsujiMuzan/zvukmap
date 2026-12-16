import Link from 'next/link'
import { useState, type ReactNode } from 'react'

import { Select } from '@/components/ui/Select/Select'
import {
  Skeleton,
  SkeletonRows,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'
import type { MusicRelease, MusicTrack } from '@/shared/types/music-catalog'
import { formatTrackDuration } from '@/utils/catalog-metrics'
import { normalizeSearch } from '@/utils/normalize-search'

import { ArtistArtwork } from '../ArtistArtwork'
import styles from './ArtistProfile.module.scss'

const releaseKinds = {
  album: 'Альбом',
  single: 'Сингл',
  ep: 'Мини-альбом',
  other: 'Релиз',
}
type TrackAction = { onPlay: (track: MusicTrack) => void }

export function MediaPaging({
  page,
  loading,
  hasError,
  loadMore,
  kind,
}: {
  page?: { nextCursor: string | null }
  loading: boolean
  hasError: boolean
  loadMore: () => void
  kind: 'tracks' | 'releases'
}) {
  if (!page?.nextCursor && !loading && !hasError) return null
  return (
    <>
      {loading && (
        <SkeletonStatus
          label={
            kind === 'tracks' ? 'Загружаем композиции…' : 'Загружаем релизы…'
          }
        >
          {kind === 'tracks' ? (
            <SkeletonRows height={42} />
          ) : (
            <div className={styles.releaseGrid}>
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className={styles.releaseCard}
                  aria-hidden="true"
                >
                  <Skeleton className={styles.albumCover} height="auto" />
                  <SkeletonRows count={2} height={16} />
                </div>
              ))}
            </div>
          )}
        </SkeletonStatus>
      )}
      {hasError && (
        <p className={styles.muted} role="status">
          {page
            ? 'Не удалось загрузить следующую страницу.'
            : 'Не удалось загрузить данные.'}
        </p>
      )}
      <button
        type="button"
        className={`${styles.secondary} ${styles.more}`}
        disabled={loading}
        onClick={loadMore}
      >
        {hasError ? 'Повторить' : 'Показать ещё'}
      </button>
    </>
  )
}

export function ProfileOverview({
  tracks,
  releases,
  tracksUrl,
  albumsUrl,
  releaseUrl,
  onPlay,
}: {
  tracks: readonly MusicTrack[] | null
  releases: readonly MusicRelease[] | null
  tracksUrl: string
  albumsUrl: string
  releaseUrl: (id: string) => string
} & TrackAction) {
  return (
    <>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2>Композиции</h2>
          {(tracks === null || tracks.length > 0) && (
            <Link className={styles.textLink} href={tracksUrl} scroll={false}>
              Все композиции →
            </Link>
          )}
        </div>
        {tracks ? (
          <TrackTable tracks={tracks.slice(0, 3)} onPlay={onPlay} />
        ) : (
          <p className={styles.muted}>Не удалось загрузить композиции.</p>
        )}
      </section>
      <section className={styles.panel}>
        <div className={styles.panelHeader}>
          <h2>Релизы</h2>
          {(releases === null || releases.length > 0) && (
            <Link className={styles.textLink} href={albumsUrl} scroll={false}>
              Вся дискография →
            </Link>
          )}
        </div>
        {releases?.length ? (
          <ReleaseGrid
            releases={releases.slice(0, 3)}
            releaseUrl={releaseUrl}
          />
        ) : (
          <p className={styles.muted}>
            {releases
              ? 'Релизы пока не добавлены.'
              : 'Не удалось загрузить релизы.'}
          </p>
        )}
      </section>
    </>
  )
}

export function ProfileTracks({
  tracks,
  onPlay,
  children,
}: {
  tracks: readonly MusicTrack[] | null
  children?: ReactNode
} & TrackAction) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState('catalog')
  const term = normalizeSearch(query)
  const matches =
    tracks?.filter(({ title }) => normalizeSearch(title).includes(term)) ?? []
  if (sort === 'duration') {
    matches.sort(
      (a, b) =>
        (a.durationSeconds ?? Number.MAX_SAFE_INTEGER) -
        (b.durationSeconds ?? Number.MAX_SAFE_INTEGER)
    )
  }
  if (sort === 'title')
    matches.sort((a, b) => a.title.localeCompare(b.title, 'ru'))

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2>Композиции</h2>
        {tracks && <span role="status">Показано — {matches.length}</span>}
      </div>
      {Boolean(tracks?.length) && (
        <div className={styles.mediaFilters} data-fields="2">
          <input
            type="search"
            aria-label="Поиск по загруженным композициям"
            placeholder="Поиск по загруженным композициям"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Select
            label="Сортировка загруженных композиций"
            value={sort}
            options={[
              { id: 'catalog', name: 'Порядок каталога' },
              { id: 'title', name: 'По названию' },
              { id: 'duration', name: 'По длительности' },
            ]}
            onChange={setSort}
          />
        </div>
      )}
      {tracks && (
        <TrackTable
          tracks={matches}
          onPlay={onPlay}
          emptyMessage={
            tracks.length
              ? 'Среди загруженных композиций совпадений нет.'
              : undefined
          }
        />
      )}
      {children}
    </section>
  )
}

export function ProfileReleases({
  releases,
  releaseUrl,
  children,
}: {
  releases: readonly MusicRelease[] | null
  releaseUrl: (id: string) => string
  children?: ReactNode
}) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState('')
  const [sort, setSort] = useState('catalog')
  const term = normalizeSearch(query)
  const matches =
    releases?.filter(
      ({ title, type }) =>
        (!kind || type === kind) && normalizeSearch(title).includes(term)
    ) ?? []
  if (sort !== 'catalog') {
    matches.sort((a, b) => {
      if (a.year === undefined || b.year === undefined)
        return Number(a.year === undefined) - Number(b.year === undefined)
      return sort === 'old' ? a.year - b.year : b.year - a.year
    })
  }

  return (
    <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2>Дискография</h2>
        {releases && <span role="status">Показано — {matches.length}</span>}
      </div>
      {Boolean(releases?.length) && (
        <div className={styles.mediaFilters}>
          <input
            type="search"
            aria-label="Поиск по загруженным релизам"
            placeholder="Поиск по загруженным релизам"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <Select
            label="Тип релиза"
            value={kind}
            options={[
              { id: '', name: 'Все релизы' },
              ...Object.entries(releaseKinds).map(([id, name]) => ({
                id,
                name,
              })),
            ]}
            onChange={setKind}
          />
          <Select
            label="Сортировка загруженных релизов"
            value={sort}
            options={[
              { id: 'catalog', name: 'Порядок каталога' },
              { id: 'new', name: 'Сначала новые' },
              { id: 'old', name: 'Сначала старые' },
            ]}
            onChange={setSort}
          />
        </div>
      )}
      {matches.length > 0 ? (
        <ReleaseGrid releases={matches} releaseUrl={releaseUrl} />
      ) : (
        releases && (
          <p className={styles.muted}>
            {releases.length
              ? 'Среди загруженных релизов совпадений нет.'
              : 'Релизы пока не добавлены.'}
          </p>
        )
      )}
      {children}
    </section>
  )
}

export function ReleaseDetail({
  release,
  tracks,
  artistName,
  backUrl,
  onPlay,
  children,
}: {
  release: MusicRelease
  tracks: readonly MusicTrack[]
  artistName: string
  backUrl: string
  children?: ReactNode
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
            {artistName}
            {release.year !== undefined && ` · ${release.year}`}
          </p>
          {sample && (
            <button
              type="button"
              className={styles.primary}
              onClick={() => onPlay(sample)}
            >
              ▶ Слушать фрагмент
            </button>
          )}
        </div>
      </div>
      <div className={styles.panelHeader}>
        <h2>Композиции релиза</h2>
        <span role="status">Показано — {tracks.length}</span>
      </div>
      <TrackTable tracks={tracks} onPlay={onPlay} />
      {children}
    </section>
  )
}

function ReleaseGrid({
  releases,
  releaseUrl,
}: {
  releases: readonly MusicRelease[]
  releaseUrl: (id: string) => string
}) {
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
              {releaseKinds[release.type]}
              {release.year !== undefined && ` · ${release.year}`}
            </p>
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
  onPlay,
  emptyMessage = 'Композиции пока не добавлены.',
}: {
  tracks: readonly MusicTrack[]
  emptyMessage?: string
} & TrackAction) {
  if (!tracks.length) return <p className={styles.muted}>{emptyMessage}</p>
  return (
    <div className={styles.trackViewport}>
      <table className={styles.trackTable}>
        <thead>
          <tr>
            <th scope="col">№</th>
            <th scope="col">Композиция</th>
            <th scope="col">
              <span aria-label="Длительность">Время</span>
            </th>
            <th scope="col">
              <span className="visually-hidden">Прослушивание</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {tracks.map((track, index) => (
            <tr key={track.id}>
              <td>{track.number ?? index + 1}</td>
              <th scope="row">{track.title}</th>
              <td>{formatTrackDuration(track.durationSeconds)}</td>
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
          ))}
        </tbody>
      </table>
    </div>
  )
}
