import Link from 'next/link'
import type { ReactNode } from 'react'

import { CountBar } from '@/components/ui/CatalogCharts/CatalogCharts'
import type {
  AnalyticsLevel,
  AnalyticsTerritory,
} from '@/shared/types/analytics'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import { artistCatalogUrl } from '@/utils/artist-catalog-url'
import { formatCount } from '@/utils/catalog-metrics'
import { cityPassportUrl } from '@/utils/city-urls'

import { WORLD_HEIGHT, WORLD_WIDTH } from '../MusicMap/project-map'
import { territoryFilters, type AnalyticsGeography } from './analytics-data'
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

export function GeographyChart({
  geography,
}: {
  geography: AnalyticsGeography
}) {
  const max = geography.regions.reduce(
    (maximum, { count }) => Math.max(maximum, count),
    1
  )

  return (
    <>
      <svg
        className={styles.geography}
        viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
        role="img"
        aria-label="Распределение исполнителей по регионам мира"
      >
        <path className={styles.land} d={geography.worldPath} />
        {geography.regions.map(({ id, path, label, count }) => {
          const share = count / max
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
  fallback,
}: {
  rows: readonly AnalyticsTerritory[]
  level: AnalyticsLevel
  onLevelChange: (level: AnalyticsLevel) => void
  filters: ArtistFilters
  fallback?: ReactNode
}) {
  return (
    <AnalyticsPanel
      title={level === 'city' ? 'Музыкальные города' : 'Музыкальные регионы'}
      description="По числу исполнителей в каталоге"
      action={<TerritoryToggle value={level} onChange={onLevelChange} />}
    >
      {fallback ??
        (rows.length ? (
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
                        href={
                          level === 'city'
                            ? cityPassportUrl(id, filters.genreId)
                            : artistCatalogUrl({
                                genreId: filters.genreId,
                                kind: filters.kind,
                                ...territoryFilters(level, id),
                              })
                        }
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
                        <CountBar value={count} max={rows[0].count} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.empty}>По выбранным фильтрам территорий нет.</p>
        ))}
    </AnalyticsPanel>
  )
}
