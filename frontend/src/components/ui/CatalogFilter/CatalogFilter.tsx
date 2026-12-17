import { useCallback, useEffect, useState } from 'react'

import { useCatalogResource } from '@/hooks/useCatalogResource'
import {
  getAnalyticsOverview,
  getCatalogCities,
} from '@/services/music-catalog/live-catalog-client'
import {
  ARTIST_AVAILABILITY_FILTERS,
  ARTIST_KIND_OPTIONS,
} from '@/shared/constants/artist-filters'
import type {
  CatalogFilterOptions,
  CatalogOption,
} from '@/shared/types/live-catalog'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import { artistCatalogQuery } from '@/utils/artist-catalog-url'
import {
  hasArtistFilters,
  hasAvailabilityFilters,
} from '@/utils/filter-artists'

import { Select } from '../Select/Select'
import { Skeleton, SkeletonStatus } from '../Skeleton/Skeleton'

import styles from './CatalogFilter.module.scss'

export function LiveCatalogFilters({
  filters,
  options,
  loading,
  showCount,
  onApply,
  onClear,
}: {
  filters: ArtistFilters
  options: CatalogFilterOptions
  loading?: boolean
  showCount?: boolean
  onApply: (filters: ArtistFilters) => void
  onClear: () => void
}) {
  const [draft, setDraft] = useState(filters)
  const regions = draft.countryCode
    ? options.regions.filter(
        ({ countryCode }) => countryCode === draft.countryCode
      )
    : options.regions

  return (
    <form
      className={styles.filterForm}
      onSubmit={(event) => {
        event.preventDefault()
        onApply(draft)
      }}
    >
      <div className={styles.filterBody}>
        <FilterSelect
          label="Музыкальный жанр"
          all="Все жанры"
          options={options.genres}
          loading={loading}
          value={draft.genreId}
          disabled={!options.genres.length}
          onChange={(genreId) => setDraft({ ...draft, genreId })}
        />
        <fieldset className={styles.filterFields}>
          <legend>География</legend>
          <FilterSelect
            label="Страна"
            all="Все страны"
            options={options.countries}
            loading={loading}
            value={draft.countryCode}
            disabled={!options.countries.length}
            onChange={(countryCode) =>
              setDraft({
                ...draft,
                countryCode,
                regionId: undefined,
                cityId: undefined,
              })
            }
          />
          <FilterSelect
            label="Регион"
            all="Все регионы"
            options={regions}
            loading={loading}
            value={draft.regionId}
            disabled={!regions.length}
            onChange={(regionId) =>
              setDraft({
                ...draft,
                regionId,
                cityId: regionId ? undefined : draft.cityId,
              })
            }
          />
          <CityFilter
            key={`${draft.countryCode ?? ''}:${draft.regionId ?? ''}`}
            countryCode={draft.countryCode}
            regionId={draft.regionId}
            cityId={draft.cityId}
            onChange={(cityId) => setDraft({ ...draft, cityId })}
          />
        </fieldset>
        <FilterSelect
          label="Тип исполнителя"
          all="Все исполнители"
          options={ARTIST_KIND_OPTIONS}
          value={draft.kind}
          onChange={(kind) => setDraft({ ...draft, kind })}
        />
        <fieldset className={styles.filterFields}>
          <legend>Доступность информации</legend>
          {ARTIST_AVAILABILITY_FILTERS.map(({ key, label }) => (
            <label key={key} className={styles.filterOption}>
              <input
                type="checkbox"
                checked={Boolean(draft[key])}
                onChange={(event) =>
                  setDraft({ ...draft, [key]: event.target.checked })
                }
              />
              {label}
            </label>
          ))}
        </fieldset>
      </div>
      <div className={styles.filterFooter}>
        {showCount && <FilteredArtistCount filters={draft} />}
        <div className={styles.filterActions}>
          <button type="submit" className={styles.apply}>
            Применить
          </button>
          <button
            type="button"
            className={styles.more}
            disabled={!hasArtistFilters(draft) && !hasArtistFilters(filters)}
            onClick={() => {
              setDraft({})
              onClear()
            }}
          >
            Сбросить
          </button>
        </div>
      </div>
    </form>
  )
}

function FilteredArtistCount({ filters }: { filters: ArtistFilters }) {
  const query = artistCatalogQuery(filters).toString()
  const [debouncedQuery, setDebouncedQuery] = useState(query)
  const hasResourceFilters = hasAvailabilityFilters(filters)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 300)
    return () => clearTimeout(timer)
  }, [query])

  const load = useCallback(
    (signal: AbortSignal) => getAnalyticsOverview(debouncedQuery, signal),
    [debouncedQuery]
  )
  const { result, retry } = useCatalogResource(
    !hasResourceFilters ? load : undefined
  )

  if (hasResourceFilters) {
    return (
      <p className={styles.filterCount}>
        Точный счётчик недоступен для фильтров по наличию данных.
      </p>
    )
  }
  if (query !== debouncedQuery || result.status === 'loading') {
    return (
      <SkeletonStatus label="Считаем исполнителей…">
        <Skeleton width="70%" height={14} />
      </SkeletonStatus>
    )
  }
  if (result.status === 'error') {
    return (
      <div className={styles.status} role="status">
        <p>Не удалось загрузить количество исполнителей.</p>
        <button type="button" className={styles.more} onClick={retry}>
          Повторить
        </button>
      </div>
    )
  }
  const count = result.data.artistCount
  return (
    <p className={styles.filterCount} role="status">
      {count === null
        ? 'Количество исполнителей недоступно.'
        : `Исполнителей по этим условиям — ${new Intl.NumberFormat('ru').format(count)}`}
    </p>
  )
}

function CityFilter({
  countryCode,
  regionId,
  cityId,
  onChange,
}: {
  countryCode?: string
  regionId?: string
  cityId?: string
  onChange: (cityId?: string) => void
}) {
  const [cities, setCities] = useState<CatalogOption[]>()
  const [hasError, setHasError] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getCatalogCities({ countryCode, regionId }, controller.signal)
      .then(setCities)
      .catch(() => {
        if (!controller.signal.aborted) setHasError(true)
      })
    return () => controller.abort()
  }, [countryCode, regionId, attempt])

  return (
    <>
      <FilterSelect
        label="Город"
        all="Все города"
        loading={!cities && !hasError}
        options={cities ?? []}
        value={cityId}
        disabled={!cities}
        onChange={onChange}
      />
      {hasError && (
        <div className={styles.status} role="status">
          <p>Не удалось загрузить города.</p>
          <button
            type="button"
            className={styles.more}
            onClick={() => {
              setHasError(false)
              setAttempt((current) => current + 1)
            }}
          >
            Повторить
          </button>
        </div>
      )}
    </>
  )
}

export function FilterSelect<Id extends string>({
  label,
  all,
  options,
  value,
  onChange,
  disabled,
  loading,
}: {
  label: string
  all: string
  options: readonly { id: Id; name: string }[]
  value?: Id
  onChange: (value?: Id) => void
  disabled?: boolean
  loading?: boolean
}) {
  const missingValue =
    value !== undefined && !options.some(({ id }) => id === value)

  return (
    <Select
      label={label}
      showLabel
      value={value}
      disabled={disabled}
      loading={loading}
      options={[
        { id: undefined, name: all },
        ...(missingValue ? [{ id: value, name: value }] : []),
        ...options,
      ]}
      onChange={onChange}
    />
  )
}
