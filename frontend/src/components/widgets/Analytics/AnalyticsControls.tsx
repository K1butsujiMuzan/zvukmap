import { Select } from '@/components/ui/Select/Select'
import type { AnalyticsLevel } from '@/shared/types/analytics'

import { territoryLabels } from './analytics-data'

import styles from './Analytics.module.scss'

export function AnalyticsSelect({
  label,
  empty,
  options,
  value,
  onChange,
  loading,
}: {
  label: string
  empty?: string
  options: readonly { id: string; name: string }[]
  value?: string
  onChange: (value: string | undefined) => void
  loading?: boolean
}) {
  return (
    <Select
      label={label}
      showLabel
      value={value}
      options={empty ? [{ id: undefined, name: empty }, ...options] : options}
      onChange={onChange}
      loading={loading}
    />
  )
}

export function TerritoryToggle({
  value,
  onChange,
}: {
  value: AnalyticsLevel
  onChange: (value: AnalyticsLevel) => void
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
