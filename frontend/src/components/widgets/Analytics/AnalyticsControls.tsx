import { territoryLabels, type TerritoryLevel } from './analytics-data'

import styles from './Analytics.module.scss'

export function AnalyticsSelect({
  label,
  empty,
  options,
  value,
  onChange,
}: {
  label: string
  empty?: string
  options: readonly { id: string; name: string }[]
  value?: string
  onChange: (value: string | undefined) => void
}) {
  return (
    <label className={styles.select}>
      <span>{label}</span>
      <select
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || undefined)}
      >
        {empty && <option value="">{empty}</option>}
        {options.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}

export function TerritoryToggle({
  value,
  onChange,
}: {
  value: TerritoryLevel
  onChange: (value: TerritoryLevel) => void
}) {
  return (
    <div
      className={styles.segmented}
      role="group"
      aria-label="Географический уровень"
    >
      {(['city', 'region'] as const).map((level) => (
        <button
          key={level}
          type="button"
          aria-pressed={value === level}
          onClick={() => onChange(level)}
        >
          {territoryLabels[level]}
        </button>
      ))}
    </div>
  )
}
