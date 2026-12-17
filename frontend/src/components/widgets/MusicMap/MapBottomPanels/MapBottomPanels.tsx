import { useId, useState } from 'react'

import { MapIcon } from '../MapIcon'
import { MAP_LEVEL_LABELS, MAP_METRICS } from '../map-layer-settings'
import type { MapLayerSettings } from '../map-layer-settings'

import styles from './MapBottomPanels.module.scss'

type Props = {
  isHidden: boolean
  genreName?: string
  otherFilterCount: number
  isLayerEmpty: boolean
  layer: MapLayerSettings
  isGenreOverviewOpen: boolean
  onToggleGenreOverview: () => void
}

export function MapBottomPanels({
  isHidden,
  genreName,
  otherFilterCount,
  isLayerEmpty,
  layer,
  isGenreOverviewOpen,
  onToggleGenreOverview,
}: Props) {
  const [isLegendOpen, setIsLegendOpen] = useState(false)
  const legendId = useId()

  if (isHidden) {
    return null
  }

  const metric = MAP_METRICS[layer.metric]
  const isHeatmap = layer.visualization === 'heatmap'
  const legendItems =
    layer.level === 'region'
      ? [
          {
            style: 'regionData',
            label: `${isHeatmap ? 'Яркость заливки' : 'Насыщенность заливки'} — число ${metric.countLabel}`,
          },
          { style: 'selectedRegion', label: 'Выбранный регион' },
        ]
      : [
          { style: 'city', label: 'Город' },
          {
            style: 'catalogCity',
            label: `${isHeatmap ? 'Размер и яркость свечения' : 'Размер точки'} — число ${metric.countLabel}`,
          },
          { style: 'selectedCity', label: 'Выбранный город' },
        ]

  const location = (
    <>
      <MapIcon name="location" />
      <span className={styles.locationText}>
        {genreName ?? 'Все жанры'} · {MAP_LEVEL_LABELS[layer.level]}
        {layer.metric !== 'artists' && ` · ${metric.label}`}
        {isHeatmap && ' · Тепловая карта'}
        {otherFilterCount > 0 && ` · Фильтры (${otherFilterCount})`}
        {isLayerEmpty && ' · Нет совпадений'}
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
