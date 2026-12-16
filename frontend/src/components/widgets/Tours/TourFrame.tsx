import type { KeyboardEventHandler, ReactNode, Ref } from 'react'

import { SiteHeader } from '@/components/layouts/SiteHeader/SiteHeader'
import { formatCount } from '@/utils/catalog-metrics'

import { MapIcon } from '../MusicMap/MapIcon'
import { SectionSidebar } from '../MusicMap/MapSidebar/MapSidebar'

import styles from './Tours.module.scss'

export function TourFrame({
  children,
  map,
  mapOnly,
  onKeyDown,
  stageRef,
  stopCount,
}: {
  children: ReactNode
  map?: ReactNode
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
        {map}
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
    <>
      <p className={styles.muted} role="status">
        Загружаем карту и города…
      </p>
      <div className={styles.skeleton} aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
    </>
  )
}
