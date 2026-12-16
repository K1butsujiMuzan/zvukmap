import type { CSSProperties } from 'react'

import { formatCount, formatShare } from '@/utils/catalog-metrics'

import styles from './CatalogCharts.module.scss'

export function CountBar({ value, max }: { value: number; max: number }) {
  return (
    <span className={styles.bar} aria-hidden="true">
      <span style={{ inlineSize: `${max ? (value / max) * 100 : 0}%` }} />
    </span>
  )
}

export function CommunityChart({
  groups,
  solo,
  unknown = 0,
}: {
  groups: number
  solo: number
  unknown?: number
}) {
  const total = groups + solo + unknown
  const groupShare = total ? groups / total : 0
  const soloShare = total ? solo / total : 0

  return (
    <div className={styles.community}>
      <div
        className={styles.donut}
        style={
          {
            '--group-share': `${groupShare * 100}%`,
            '--known-share': `${total ? ((groups + solo) / total) * 100 : 0}%`,
          } as CSSProperties
        }
        data-empty={!total}
        aria-hidden="true"
      >
        <div>
          <strong>{formatCount(total)}</strong>
          <span>Всего</span>
        </div>
      </div>
      <ul className={styles.legend}>
        <li>
          <span className={styles.dot} aria-hidden="true" />
          <div>
            Музыкальные группы <strong>{formatShare(groupShare)}</strong>
            <small>{formatCount(groups)}</small>
          </div>
        </li>
        <li>
          <span className={styles.dot} data-secondary aria-hidden="true" />
          <div>
            Сольные исполнители <strong>{formatShare(soloShare)}</strong>
            <small>{formatCount(solo)}</small>
          </div>
        </li>
        {unknown > 0 && (
          <li>
            <span className={styles.dot} data-unknown aria-hidden="true" />
            <div>
              Тип не указан <strong>{formatShare(unknown / total)}</strong>
              <small>{formatCount(unknown)}</small>
            </div>
          </li>
        )}
      </ul>
    </div>
  )
}
