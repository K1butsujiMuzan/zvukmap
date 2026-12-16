import type { KeyboardEventHandler, ReactNode, Ref } from 'react'

import { SiteHeader } from '@/components/layouts/SiteHeader/SiteHeader'
import {
  Skeleton,
  SkeletonMap,
  SkeletonRows,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'
import { formatCount } from '@/utils/catalog-metrics'

import { MapIcon } from '../MusicMap/MapIcon'
import { SectionSidebar } from '../MusicMap/MapSidebar/MapSidebar'

import styles from './Tours.module.scss'

export function TourFrame({
  children,
  map,
  mapPending,
  mapOnly,
  onKeyDown,
  stageRef,
  stopCount,
}: {
  children: ReactNode
  map?: ReactNode
  mapPending?: boolean
  mapOnly?: boolean
  onKeyDown?: KeyboardEventHandler<HTMLElement>
  stageRef?: Ref<HTMLDivElement>
  stopCount?: number
}) {
  return (
    <main
      className={styles.planner}
      data-map-only={mapOnly || undefined}
      onKeyDown={onKeyDown}
    >
      {!mapOnly && <SiteHeader floating />}
      <div ref={stageRef} className={styles.stage}>
        {!mapOnly && (
          <div className={styles.sidebar}>
            <SectionSidebar current="tours" />
          </div>
        )}
        {mapPending ? <SkeletonMap /> : map}
        {!mapOnly && stopCount !== undefined && (
          <div className={styles.mapFooter}>
            <details className={styles.legend}>
              <summary>
                <MapIcon name="info" />
                Обозначения
              </summary>
              <ul>
                <li>Точка · город</li>
                <li>Номер · остановка маршрута</li>
                <li>Линия · участок между городами</li>
              </ul>
            </details>
            <span>Городов · {formatCount(stopCount)}</span>
          </div>
        )}
      </div>
      {!mapOnly && (
        <aside className={styles.panel} aria-labelledby="tour-title">
          <header className={styles.panelHeading}>
            <MapIcon name="tours" />
            <h1 id="tour-title">Гастрольный конструктор</h1>
          </header>
          {children}
        </aside>
      )}
    </main>
  )
}

export function TourPending({ onRetry }: { onRetry?: () => void }) {
  if (onRetry) {
    return (
      <div className={styles.loadError}>
        <p role="status">Не удалось загрузить карту.</p>
        <button className={styles.secondary} type="button" onClick={onRetry}>
          Повторить
        </button>
      </div>
    )
  }

  return (
    <SkeletonStatus
      className={styles.skeleton}
      label="Загружаем города и конструктор маршрута…"
    >
      <div className={styles.tabs}>
        <Skeleton height={34} />
        <Skeleton height={34} />
      </div>
      <Skeleton height={40} />
      <Skeleton width="54%" height={19} />
      <SkeletonRows count={2} height={47} />
      <Skeleton height={41} />
    </SkeletonStatus>
  )
}
