import { useId } from 'react'

import { MAP_LEVEL_LABELS, MAP_METRICS } from '../map-layer-settings'
import type { MapLayerSettings } from '../map-layer-settings'

import styles from './MapLayerOptions.module.scss'

const levels: readonly MapLayerSettings['level'][] = ['city', 'region']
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

      <div className={styles.mode}>
        <span>Визуализация</span>
        <strong>Стандартная карта</strong>
      </div>
    </div>
  )
}
