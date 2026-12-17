import { Select } from '@/components/ui/Select/Select'
import { ARTIST_KIND_OPTIONS } from '@/shared/constants/artist-filters'
import type { ArtistFilters, MusicGenre } from '@/shared/types/music-catalog'
import { hasArtistFilters } from '@/utils/filter-artists'

import { type TourCity } from './tour-geography'

import styles from './Tours.module.scss'

export function TourFilters({
  route,
  genres,
  genresLoading,
  retryGenres,
  filters,
  distance,
  onChange,
  onDistanceChange,
}: {
  route: readonly TourCity[]
  genres: readonly MusicGenre[]
  genresLoading: boolean
  retryGenres?: () => void
  filters: ArtistFilters
  distance: string
  onChange: (filters: ArtistFilters) => void
  onDistanceChange: (distance: string) => void
}) {
  const regions = new Map<string, string>()
  for (const { regionId, regionName } of route) {
    if (regionId) regions.set(regionId, regionName ?? regionId)
  }
  const cities = route.filter(
    ({ regionId }) => !filters.regionId || regionId === filters.regionId
  )
  const count =
    Object.values(filters).filter(Boolean).length + Number(Boolean(distance))
  const invalidDistance =
    distance !== '' &&
    !(Number.isSafeInteger(Number(distance)) && Number(distance) > 0)

  return (
    <details className={styles.filters}>
      <summary>
        Фильтры
        {count > 0 && <span className={styles.filterCount}>{count}</span>}
      </summary>
      <div className={styles.filterFields}>
        <Select
          label="Музыкальный жанр"
          showLabel
          value={filters.genreId}
          loading={genresLoading}
          options={[{ id: undefined, name: 'Все жанры' }, ...genres]}
          onChange={(genreId) => onChange({ ...filters, genreId })}
        />
        <Select
          label="Тип исполнителя"
          showLabel
          value={filters.kind}
          options={[
            { id: undefined, name: 'Все исполнители' },
            ...ARTIST_KIND_OPTIONS,
          ]}
          onChange={(kind) => onChange({ ...filters, kind })}
        />
        <Select
          label="Регион"
          showLabel
          value={filters.regionId}
          disabled={!regions.size}
          options={[
            { id: undefined, name: 'Все регионы маршрута' },
            ...[...regions].map(([id, name]) => ({ id, name })),
          ]}
          onChange={(regionId) =>
            onChange({
              ...filters,
              regionId,
              cityId:
                !regionId ||
                route.some(
                  ({ id, regionId: cityRegion }) =>
                    id === filters.cityId && regionId === cityRegion
                )
                  ? filters.cityId
                  : undefined,
            })
          }
        />
        <Select
          label="Город"
          showLabel
          value={filters.cityId}
          disabled={!cities.length}
          options={[{ id: undefined, name: 'Все города маршрута' }, ...cities]}
          onChange={(cityId) => onChange({ ...filters, cityId })}
        />
      </div>
      {retryGenres && (
        <p className={styles.muted} role="status">
          Жанры не загрузились.{' '}
          <button
            type="button"
            className={styles.textButton}
            onClick={retryGenres}
          >
            Повторить
          </button>
        </p>
      )}
      <div className={styles.filterFlags}>
        <label>
          <input
            type="checkbox"
            checked={Boolean(filters.hasSocialLinks)}
            onChange={(event) =>
              onChange({
                ...filters,
                hasSocialLinks: event.target.checked || undefined,
              })
            }
          />
          Есть социальные сети
        </label>
        <label>
          <input
            type="checkbox"
            checked={Boolean(filters.hasProfessionalContacts)}
            onChange={(event) =>
              onChange({
                ...filters,
                hasProfessionalContacts: event.target.checked || undefined,
              })
            }
          />
          Есть профессиональные контакты
        </label>
      </div>
      <label className={styles.distance}>
        Максимальное расстояние между городами, км
        <input
          type="number"
          min="1"
          step="1"
          inputMode="numeric"
          placeholder="Без ограничения"
          value={distance}
          aria-invalid={invalidDistance || undefined}
          onChange={(event) => onDistanceChange(event.currentTarget.value)}
        />
      </label>
      <p className={styles.muted}>
        {invalidDistance
          ? 'Укажите целое число больше нуля.'
          : 'Лимит для соседних городов маршрута по прямой.'}
      </p>
      {(hasArtistFilters(filters) || distance) && (
        <button
          className={styles.textButton}
          type="button"
          onClick={() => {
            onChange({})
            onDistanceChange('')
          }}
        >
          Сбросить фильтры
        </button>
      )}
    </details>
  )
}
