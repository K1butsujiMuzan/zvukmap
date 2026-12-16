import { useMemo, useState } from 'react'

import { Skeleton, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { formatCount } from '@/utils/catalog-metrics'

import { rankCatalogCities } from '../data/catalog-geography'
import type { CatalogCity } from '../data/catalog-geography'

import styles from './CatalogSummary.module.scss'

const CITY_PAGE_SIZE = 8

type CountRow = {
  id: string
  name: string
  count: number | null
  isSelected?: boolean
  onSelect: () => void
}

export function CatalogStats({
  items,
}: {
  items: readonly { label: string; value: number }[]
}) {
  return (
    <dl className={styles.stats}>
      {items.map(({ label, value }) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{formatCount(value)}</dd>
        </div>
      ))}
    </dl>
  )
}

export function CatalogStatsSkeleton() {
  return (
    <SkeletonStatus className={styles.stats} label="Загружаем статистику…">
      {[0, 1, 2, 3].map((item) => (
        <div key={item} aria-hidden="true">
          <Skeleton width="76%" height={13} />
          <Skeleton width="46%" height={23} />
        </div>
      ))}
    </SkeletonStatus>
  )
}

export function CatalogCountList({
  rows,
  ordered = false,
}: {
  rows: readonly CountRow[]
  ordered?: boolean
}) {
  const maxCount = rows.reduce((max, row) => Math.max(max, row.count ?? 0), 1)
  const List = ordered ? 'ol' : 'ul'

  return (
    <List className={styles.ranking}>
      {rows.map((row) => (
        <li key={row.id}>
          <button
            type="button"
            className={styles.row}
            aria-pressed={row.isSelected}
            onClick={row.onSelect}
          >
            <span>{row.name}</span>
            {row.count === null ? (
              <>
                <span aria-hidden="true" />
                <strong aria-label="Количество неизвестно">—</strong>
              </>
            ) : (
              <>
                <span className={styles.bar} aria-hidden="true">
                  <span
                    style={{ inlineSize: `${(row.count / maxCount) * 100}%` }}
                  />
                </span>
                <strong>{formatCount(row.count)}</strong>
              </>
            )}
          </button>
        </li>
      ))}
    </List>
  )
}

export function CatalogCityRanking({
  cities,
  onSelectCity,
}: {
  cities: ReadonlyMap<string, CatalogCity>
  onSelectCity: (city: CatalogCity) => void
}) {
  const [limit, setLimit] = useState(CITY_PAGE_SIZE)
  const rankedCities = useMemo(() => rankCatalogCities(cities), [cities])

  return (
    <>
      <CatalogCountList
        ordered
        rows={rankedCities.slice(0, limit).map((city) => ({
          id: city.place.id,
          name: city.place.name,
          count: city.count,
          onSelect: () => onSelectCity(city),
        }))}
      />
      {rankedCities.length > limit && (
        <button
          type="button"
          className={styles.action}
          onClick={() => setLimit((current) => current + CITY_PAGE_SIZE)}
        >
          Показать ещё города
        </button>
      )}
    </>
  )
}
