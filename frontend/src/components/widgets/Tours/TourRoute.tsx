import Link from 'next/link'
import { useState } from 'react'

import { Skeleton, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { formatCount } from '@/utils/catalog-metrics'
import { cityPassportUrl } from '@/utils/city-urls'
import { normalizeSearch } from '@/utils/normalize-search'

import { MapIcon } from '../MusicMap/MapIcon'
import {
  cityDistance,
  describeCity,
  type TourCity,
  type TourGeography,
} from './tour-geography'

import styles from './Tours.module.scss'

export function TourRoute({
  geography,
  route,
  artistCount,
  statsLoading,
  maximumDistance,
  onAdd,
  onRemove,
  onMove,
  onClear,
  onShowPartners,
  onFit,
}: {
  geography?: TourGeography
  route: readonly TourCity[]
  artistCount?: number
  statsLoading: boolean
  maximumDistance?: number
  onAdd: (city: TourCity) => void
  onRemove: (id: string) => void
  onMove: (id: string, offset: -1 | 1) => void
  onClear: () => void
  onShowPartners: () => void
  onFit: () => void
}) {
  const [query, setQuery] = useState('')
  const terms = normalizeSearch(query).split(' ').filter(Boolean)
  const selectedIds = new Set(route.map(({ id }) => id))
  const last = route.at(-1)
  const matches =
    terms.length && geography
      ? [...geography.cities.values()]
          .filter(
            (city) =>
              !selectedIds.has(city.id) &&
              terms.every((term) =>
                normalizeSearch(`${city.name} ${describeCity(city)}`).includes(
                  term
                )
              )
          )
          .sort(
            (a, b) =>
              Number(normalizeSearch(b.name).startsWith(terms[0])) -
                Number(normalizeSearch(a.name).startsWith(terms[0])) ||
              a.rank - b.rank ||
              a.name.localeCompare(b.name, 'ru')
          )
          .slice(0, 7)
      : []
  const totalDistance = route
    .slice(1)
    .reduce((sum, city, index) => sum + cityDistance(route[index], city), 0)

  return (
    <div className={styles.route}>
      <section className={styles.citySearch} aria-label="Добавить город">
        <h2>Добавить город</h2>
        <label className={styles.search}>
          <span className="visually-hidden">Найти город</span>
          <MapIcon name="search" />
          <input
            type="search"
            placeholder="Найти город"
            value={query}
            disabled={!geography}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {terms.length > 0 && geography ? (
          matches.length ? (
            <ul className={styles.suggestions} aria-label="Найденные города">
              {matches.map((city) => {
                const distance = last && cityDistance(last, city)
                const overLimit =
                  distance !== undefined &&
                  maximumDistance !== undefined &&
                  distance > maximumDistance
                return (
                  <li key={city.id}>
                    <button
                      type="button"
                      disabled={overLimit}
                      onClick={() => {
                        onAdd(city)
                        setQuery('')
                      }}
                    >
                      <span>
                        <strong>{city.name}</strong>
                        <small>{describeCity(city)}</small>
                      </span>
                      {distance !== undefined && (
                        <small>
                          {formatCount(distance)} км
                          {overLimit && ' · больше лимита'}
                        </small>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className={styles.muted} role="status">
              Подходящие города не найдены.
            </p>
          )
        ) : (
          <p className={styles.hint}>
            <MapIcon name="location" />
            Выберите город на карте или воспользуйтесь поиском.
          </p>
        )}
      </section>

      <section aria-label="Ваш маршрут">
        <div className={styles.heading}>
          <h2>Ваш маршрут</h2>
          {route.length > 1 && (
            <button type="button" className={styles.textButton} onClick={onFit}>
              Показать маршрут
            </button>
          )}
        </div>
        {route.length ? (
          <ol className={styles.stops}>
            {route.map((city, index) => {
              const distance =
                index > 0 ? cityDistance(route[index - 1], city) : undefined
              const overLimit =
                distance !== undefined &&
                maximumDistance !== undefined &&
                distance > maximumDistance
              return (
                <li key={city.id}>
                  <span className={styles.sequence} aria-hidden="true">
                    {index + 1}
                  </span>
                  <div className={styles.stopInfo}>
                    <h3>{city.name}</h3>
                    <p className={styles.muted}>{describeCity(city)}</p>
                    {typeof city.artistCount === 'number' && (
                      <p className={styles.muted}>
                        Исполнителей · {formatCount(city.artistCount)}
                      </p>
                    )}
                    <Link
                      className={styles.textLink}
                      href={cityPassportUrl(city.id)}
                    >
                      Музыкальный паспорт →
                    </Link>
                    {distance !== undefined && (
                      <p
                        className={styles.legDistance}
                        data-over-limit={overLimit || undefined}
                      >
                        {formatCount(distance)} км от предыдущего города
                        {overLimit && ' · больше лимита'}
                      </p>
                    )}
                  </div>
                  <div className={styles.stopActions}>
                    <button
                      type="button"
                      aria-label={`Поднять город «${city.name}»`}
                      title="Поднять"
                      disabled={index === 0}
                      onClick={() => onMove(city.id, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`Опустить город «${city.name}»`}
                      title="Опустить"
                      disabled={index === route.length - 1}
                      onClick={() => onMove(city.id, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={`Удалить город «${city.name}»`}
                      title="Удалить город"
                      onClick={() => onRemove(city.id)}
                    >
                      ×
                    </button>
                  </div>
                </li>
              )
            })}
          </ol>
        ) : (
          <div className={styles.emptyRoute}>
            <MapIcon name="tours" />
            <h3>Маршрут пока пуст</h3>
            <p>
              Добавьте города, чтобы проложить маршрут и посмотреть местных
              исполнителей.
            </p>
          </div>
        )}
      </section>

      <dl className={styles.stats}>
        <div>
          <dt>Городов в маршруте</dt>
          <dd>{formatCount(route.length)}</dd>
        </div>
        <div>
          <dt>Исполнителей по остановкам (сумма)</dt>
          <dd>
            {statsLoading ? (
              <SkeletonStatus label="Считаем исполнителей на маршруте…">
                <Skeleton width={48} height={16} />
              </SkeletonStatus>
            ) : artistCount === undefined ? (
              '—'
            ) : (
              formatCount(artistCount)
            )}
          </dd>
        </div>
        {route.length > 1 && (
          <div>
            <dt>Расстояние по прямой</dt>
            <dd>{formatCount(totalDistance)} км</dd>
          </div>
        )}
      </dl>
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primary}
          disabled={!route.length}
          onClick={onShowPartners}
        >
          <MapIcon name="artists" />
          Найти партнёров
        </button>
        <button
          type="button"
          className={styles.secondary}
          disabled={!route.length}
          onClick={onClear}
        >
          Очистить маршрут
        </button>
      </div>
    </div>
  )
}
