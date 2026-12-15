import { useId, useState } from 'react'

import { MapIcon } from '../MapIcon'

import styles from './MapBottomPanels.module.scss'

type Props = {
  isHidden: boolean
  genreName?: string
  otherFilterCount: number
  isFilteredCatalogEmpty: boolean
  level: 'Города' | 'Регионы'
  isGenreOverviewOpen: boolean
  onToggleGenreOverview: () => void
}

const legendItems = [
  { style: 'city', label: 'Город' },
  { style: 'catalogCity', label: 'Город с исполнителями' },
  { style: 'region', label: 'Выбранный регион' },
] as const

export function MapBottomPanels({
  isHidden,
  genreName,
  otherFilterCount,
  isFilteredCatalogEmpty,
  level,
  isGenreOverviewOpen,
  onToggleGenreOverview,
}: Props) {
  const [isLegendOpen, setIsLegendOpen] = useState(false)
  const legendId = useId()

  if (isHidden) {
    return null
  }

  const location = (
    <>
      <MapIcon name="location" />
      <span className={styles.locationText}>
        {genreName ?? 'Все жанры'} · {level}
        {otherFilterCount > 0 && ` · Фильтры (${otherFilterCount})`}
        {isFilteredCatalogEmpty && ' · Нет совпадений'}
      </span>
    </>
  )

  return (
    <div className={styles.bottom}>
      <div className={styles.legend}>
        <button
          type="button"
          className={styles.pill}
          aria-expanded={isLegendOpen}
          aria-controls={isLegendOpen ? legendId : undefined}
          onClick={() => setIsLegendOpen((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === 'Escape' && isLegendOpen) {
              event.stopPropagation()
              setIsLegendOpen(false)
            }
          }}
        >
          <MapIcon name="info" />
          Обозначения
          <span className={styles.chevron}>
            <MapIcon name="chevron" />
          </span>
        </button>
        {isLegendOpen && (
          <ul id={legendId} className={styles.legendList}>
            {legendItems.map(({ style, label }) => (
              <li key={style}>
                <span
                  className={styles.swatch}
                  data-symbol={style}
                  aria-hidden="true"
                />
                {label}
              </li>
            ))}
          </ul>
        )}
      </div>
      {genreName ? (
        <button
          type="button"
          className={`${styles.pill} ${styles.location}`}
          aria-label={`География жанра «${genreName}»`}
          aria-pressed={isGenreOverviewOpen}
          onClick={onToggleGenreOverview}
        >
          {location}
        </button>
      ) : (
        <span className={`${styles.pill} ${styles.location}`}>{location}</span>
      )}
    </div>
  )
}
