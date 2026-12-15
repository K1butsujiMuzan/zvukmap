import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'

import type { ArtistFilters } from '@/shared/types/music-catalog'
import { artistCatalogUrl } from '@/utils/artist-catalog-url'

import { WORLD_HEIGHT, WORLD_WIDTH } from '../MusicMap/project-map'
import {
  formatCount,
  formatShare,
  territoryFilters,
  type Territory,
  type TerritoryLevel,
} from './analytics-data'
import type { AnalyticsGeography } from './Analytics'
import { TerritoryToggle } from './AnalyticsControls'

import styles from './Analytics.module.scss'

export function AnalyticsPanel({
  title,
  description,
  action,
  children,
}: {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className={styles.panel}>
      <header className={styles.panelHeading}>
        <div>
          <h2>{title}</h2>
          {description && <p>{description}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

export function AnalyticsBar({ value, max }: { value: number; max: number }) {
  return (
    <span className={styles.bar} aria-hidden="true">
      <span style={{ inlineSize: `${max ? (value / max) * 100 : 0}%` }} />
    </span>
  )
}

export function GeographyChart({
  geography,
  regions,
}: {
  geography: AnalyticsGeography
  regions: readonly Territory[]
}) {
  const counts = new Map(regions.map(({ id, count }) => [id, count]))
  const max = regions[0]?.count ?? 1
  const markers = geography.regions.filter(({ id }) => counts.has(id))

  return (
    <>
      <svg
        className={styles.geography}
        viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
        role="img"
        aria-label="Распределение исполнителей по регионам мира"
      >
        <path className={styles.land} d={geography.worldPath} />
        {markers.map(({ id, path, label }) => {
          const share = (counts.get(id) ?? 0) / max
          return (
            <g key={id} style={{ opacity: 0.35 + share * 0.65 }}>
              <path className={styles.highlightedRegion} d={path} />
              <circle
                className={styles.geographyPoint}
                cx={label[0]}
                cy={label[1]}
                r={2 + share * 2.5}
              />
            </g>
          )
        })}
      </svg>
      <div className={styles.geographyLegend}>
        <span>Меньше исполнителей</span>
        <span aria-hidden="true" />
        <span>Больше исполнителей</span>
      </div>
    </>
  )
}

export function TerritoryRanking({
  rows,
  level,
  onLevelChange,
  filters,
}: {
  rows: readonly Territory[]
  level: TerritoryLevel
  onLevelChange: (level: TerritoryLevel) => void
  filters: ArtistFilters
}) {
  return (
    <AnalyticsPanel
      title={level === 'city' ? 'Музыкальные города' : 'Музыкальные регионы'}
      description="По числу исполнителей в каталоге"
      action={<TerritoryToggle value={level} onChange={onLevelChange} />}
    >
      <div className={styles.tableScroll}>
        <table
          className={styles.table}
          aria-label={`Рейтинг территорий · ${level === 'city' ? 'города' : 'регионы'}`}
        >
          <thead>
            <tr>
              <th scope="col">№</th>
              <th scope="col">{level === 'city' ? 'Город' : 'Регион'}</th>
              <th scope="col">Исполнители</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ id, name, count, regionName }, index) => (
              <tr key={id}>
                <td>{index + 1}</td>
                <th scope="row">
                  <Link
                    className={styles.textLink}
                    href={artistCatalogUrl({
                      ...filters,
                      ...territoryFilters(level, id),
                    })}
                  >
                    {name}
                  </Link>
                  {regionName && regionName !== name && (
                    <small>{regionName}</small>
                  )}
                </th>
                <td>
                  <div className={styles.tableMeasure}>
                    <strong>{formatCount(count)}</strong>
                    <AnalyticsBar value={count} max={rows[0].count} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AnalyticsPanel>
  )
}

export function CommunityChart({
  groups,
  solo,
}: {
  groups: number
  solo: number
}) {
  const total = groups + solo
  const groupShare = total ? groups / total : 0
  const soloShare = total ? solo / total : 0

  return (
    <div className={styles.community}>
      <div
        className={styles.donut}
        style={{ '--group-share': `${groupShare * 100}%` } as CSSProperties}
        data-empty={!total}
        aria-hidden="true"
      >
        <div>
          <strong>{formatCount(total)}</strong>
          <span>Всего</span>
        </div>
      </div>
      <ul className={styles.communityLegend}>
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
      </ul>
    </div>
  )
}
