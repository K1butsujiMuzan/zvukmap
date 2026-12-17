import { useId } from 'react'

import {
  MAP_LEVEL_LABELS,
  MAP_METRICS,
  MAP_VISUALIZATIONS,
} from '../map-layer-settings'
import type { MapLayerSettings } from '../map-layer-settings'

import styles from './MapLayerOptions.module.scss'

const levels: readonly MapLayerSettings['level'][] = ['city', 'region']
const visualizations = ['standard', 'heatmap'] as const
const metrics: readonly MapLayerSettings['metric'][] = [
  'artists',
  'group',
  'solo',
]

type Props = {
  layer: MapLayerSettings
  onChange: (layer: MapLayerSettings) => void
}

export function MapLayerOptions({ layer, onChange }: Props) {
  const id = useId()

  return (
    <div className={styles.options}>
      <fieldset className={styles.group}>
        <legend>Географический уровень</legend>
        <div className={styles.levels}>
          {levels.map((level) => (
            <label key={level} className={styles.option}>
              <input
                type="radio"
                name={`${id}-level`}
                checked={layer.level === level}
                onChange={() => onChange({ ...layer, level })}
              />
              {MAP_LEVEL_LABELS[level]}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>Отображаемый показатель</legend>
        <div className={styles.metrics}>
          {metrics.map((metric) => (
            <label key={metric} className={styles.option}>
              <input
                type="radio"
                name={`${id}-metric`}
                checked={layer.metric === metric}
                onChange={() => onChange({ ...layer, metric })}
              />
              {MAP_METRICS[metric].label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={styles.group}>
        <legend>Визуализация</legend>
        <div className={styles.levels}>
          {visualizations.map((visualization) => (
            <label key={visualization} className={styles.option}>
              <input
                type="radio"
                name={`${id}-visualization`}
                checked={layer.visualization === visualization}
                onChange={() => onChange({ ...layer, visualization })}
              />
              {MAP_VISUALIZATIONS[visualization]}
            </label>
          ))}
        </div>
      </fieldset>
    </div>
  )
}
