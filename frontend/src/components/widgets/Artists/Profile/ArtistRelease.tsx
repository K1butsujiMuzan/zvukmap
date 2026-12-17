import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'

import {
  Skeleton,
  SkeletonRows,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'
import { useCatalogPages } from '@/hooks/useCatalogPages'
import {
  CatalogRequestError,
  getRelease,
  getReleaseTracks,
} from '@/services/music-catalog/live-catalog-client'
import type { CatalogRelease } from '@/shared/types/live-catalog'
import type { MusicRelease, MusicTrack } from '@/shared/types/music-catalog'

import { MediaPaging, ReleaseDetail } from './ProfileMedia'

import styles from './ArtistProfile.module.scss'

type ReleaseProps = {
  artistId: string
  artistName: string
  backUrl: string
  knownRelease?: MusicRelease
  onPlay: (track: MusicTrack) => void
}

export function ArtistRelease({
  groupId,
  ...props
}: ReleaseProps & { groupId: string }) {
  const { artistId, backUrl } = props
  const includeGroup = !props.knownRelease
  const [release, setRelease] = useState<CatalogRelease>()
  const [error, setError] = useState<'missing' | 'unavailable'>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getRelease(artistId, groupId, includeGroup, controller.signal)
      .then(setRelease)
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            error instanceof CatalogRequestError && error.status === 404
              ? 'missing'
              : 'unavailable'
          )
        }
      })
    return () => controller.abort()
  }, [artistId, groupId, includeGroup, attempt])

  if (release) return <Edition release={release} {...props} />

  return (
    <section className={styles.panel}>
      <Link href={backUrl} className={styles.textLink} scroll={false}>
        ← К дискографии
      </Link>
      {error ? (
        <p className={styles.muted} role="status">
          {error === 'missing'
            ? 'Издание этого релиза не найдено.'
            : 'Не удалось загрузить релиз.'}
        </p>
      ) : (
        <SkeletonStatus label="Загружаем релиз…">
          <div className={styles.releaseHero}>
            <Skeleton height="auto" className={styles.albumCover} />
            <SkeletonRows count={3} height={22} />
          </div>
          <SkeletonRows height={41} />
        </SkeletonStatus>
      )}
      {error === 'unavailable' && (
        <button
          type="button"
          className={styles.secondary}
          onClick={() => {
            setError(undefined)
            setAttempt((value) => value + 1)
          }}
        >
          Повторить
        </button>
      )}
    </section>
  )
}

function Edition({
  release,
  artistId,
  artistName,
  knownRelease,
  backUrl,
  onPlay,
}: ReleaseProps & { release: CatalogRelease }) {
  const { editionId } = release
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      getReleaseTracks(artistId, editionId, cursor, signal),
    [artistId, editionId]
  )
  const pages = useCatalogPages(load, release.tracks)
  return (
    <ReleaseDetail
      release={
        knownRelease
          ? { ...knownRelease, year: knownRelease.year ?? release.release.year }
          : release.release
      }
      artistName={artistName}
      backUrl={backUrl}
      tracks={pages.page?.items ?? []}
      onPlay={onPlay}
    >
      <MediaPaging {...pages} kind="tracks" />
    </ReleaseDetail>
  )
}
