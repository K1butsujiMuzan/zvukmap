import { useState } from 'react'

import type {
  ArtistFilters,
  ArtistKind,
  MusicCatalog,
} from '@/shared/types/music-catalog'
import { filterArtists, hasArtistFilters } from '@/utils/filter-artists'

import styles from './MapSearch.module.scss'

const artistKinds: readonly { id: ArtistKind; name: string }[] = [
  { id: 'group', name: 'Музыкальные группы' },
  { id: 'solo', name: 'Сольные исполнители' },
]

const availabilityOptions = [
  { key: 'hasCompositions', label: 'Есть композиции' },
  { key: 'hasMusicLinks', label: 'Есть ссылки на музыкальные платформы' },
  { key: 'hasSocialLinks', label: 'Есть социальные сети' },
  { key: 'hasProfessionalContacts', label: 'Есть профессиональные контакты' },
] as const

export function CatalogFilter({
  catalog,
  filters,
  hasError,
  onApply,
  onClear,
  onRetry,
}: {
  catalog?: MusicCatalog
  filters: ArtistFilters
  hasError: boolean
  onApply: (filters: ArtistFilters) => void
  onClear: () => void
  onRetry: () => void
}) {
  const [draft, setDraft] = useState(filters)

  if (hasError) {
    return (
      <div className={styles.status} role="status">
        <p>Не удалось загрузить каталог исполнителей.</p>
        <button type="button" className={styles.more} onClick={onRetry}>
          Повторить
        </button>
      </div>
    )
  }

  if (!catalog) {
    return (
      <p className={styles.status} role="status">
        Загружаем каталог…
      </p>
    )
  }

  const { artists, genres } = catalog
  const regions = new Map<string, string>()
  const cities = new Map<string, string>()

  for (const { origin } of artists) {
    if (origin.regionId) {
      regions.set(
        origin.regionId,
        origin.regionName || regions.get(origin.regionId) || origin.regionId
      )
    }
    if (!draft.regionId || draft.regionId === origin.regionId) {
      cities.set(origin.cityId, origin.cityName)
    }
  }

  function updateDraft<Key extends keyof ArtistFilters>(
    key: Key,
    value: ArtistFilters[Key]
  ) {
    setDraft((current) => ({ ...current, [key]: value }))
  }

  function changeRegion(regionId?: string) {
    setDraft((current) => {
      const cityMatchesRegion = artists.some(
        ({ origin }) =>
          origin.regionId === regionId && origin.cityId === current.cityId
      )
      return {
        ...current,
        regionId,
        cityId: !regionId || cityMatchesRegion ? current.cityId : undefined,
      }
    })
  }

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
          options={genres}
          value={draft.genreId}
          onChange={(value) => updateDraft('genreId', value)}
        />
        <fieldset className={styles.filterFields}>
          <legend>География</legend>
          <FilterSelect
            label="Регион"
            all="Все регионы"
            options={sortOptions(regions)}
            value={draft.regionId}
            onChange={changeRegion}
          />
          <FilterSelect
            label="Город"
            all="Все города"
            options={sortOptions(cities)}
            value={draft.cityId}
            onChange={(value) => updateDraft('cityId', value)}
          />
        </fieldset>
        <FilterSelect
          label="Тип исполнителя"
          all="Все исполнители"
          options={artistKinds}
          value={draft.kind}
          onChange={(value) => updateDraft('kind', value)}
        />
        <fieldset className={styles.filterFields}>
          <legend>Доступность информации</legend>
          {availabilityOptions.map(({ key, label }) => (
            <label key={key} className={styles.filterOption}>
              <input
                type="checkbox"
                checked={Boolean(draft[key])}
                onChange={(event) => updateDraft(key, event.target.checked)}
              />
              {label}
            </label>
          ))}
        </fieldset>
      </div>
      <div className={styles.filterFooter}>
        <p className={styles.filterCount} role="status">
          Исполнителей по этим условиям — {filterArtists(artists, draft).length}
        </p>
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

function sortOptions(options: Map<string, string>) {
  return [...options]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru'))
}

function FilterSelect<Id extends string>({
  label,
  all,
  options,
  value,
  onChange,
}: {
  label: string
  all: string
  options: readonly { id: Id; name: string }[]
  value?: Id
  onChange: (value?: Id) => void
}) {
  return (
    <label className={styles.filterSelect}>
      {label}
      <select
        value={value ?? ''}
        onChange={(event) => {
          const value = event.currentTarget.value
          onChange(options.find(({ id }) => id === value)?.id)
        }}
      >
        <option value="">{all}</option>
        {options.map(({ id, name }) => (
          <option value={id} key={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  )
}
