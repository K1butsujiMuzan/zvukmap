import Link from 'next/link'
import { useCallback, useState } from 'react'

import {
  CommunityChart,
  CountBar,
} from '@/components/ui/CatalogCharts/CatalogCharts'
import { SkeletonRows, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { useCatalogResource } from '@/hooks/useCatalogResource'
import { compareAnalyticsTerritories } from '@/services/music-catalog/live-catalog-client'
import type {
  AnalyticsLevel,
  AnalyticsTerritory,
} from '@/shared/types/analytics'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import {
  artistCatalogQuery,
  artistCatalogUrl,
} from '@/utils/artist-catalog-url'
import { formatCount, formatShare } from '@/utils/catalog-metrics'
import { cityPassportUrl } from '@/utils/city-urls'
import { territoryFilters } from './analytics-data'
import { AnalyticsPanel } from './AnalyticsCharts'
import { AnalyticsSelect, TerritoryToggle } from './AnalyticsControls'
import { AnalyticsError } from './AnalyticsLoading'

import styles from './Analytics.module.scss'

function initialPair(options: readonly AnalyticsTerritory[], firstId?: string) {
  const first = options.find(({ id }) => id === firstId) ?? options.at(0)
  const second = options.find(({ id }) => id !== first?.id)
  return [first?.id, second?.id] as const
}

export function TerritoryComparison({
  territories,
  filters,
}: {
  territories: Record<AnalyticsLevel, readonly AnalyticsTerritory[]>
  filters: ArtistFilters
}) {
  const initialLevel = filters.regionId && !filters.cityId ? 'region' : 'city'
  const { genreId, kind } = filters
  const [level, setLevel] = useState<AnalyticsLevel>(initialLevel)
  const [[firstId, secondId], setPair] = useState(() =>
    initialPair(territories[initialLevel], filters.cityId || filters.regionId)
  )
  const [showShare, setShowShare] = useState(false)
  const options = territories[level]
  const first = options.find(({ id }) => id === firstId)
  const second = options.find(({ id }) => id === secondId)

  function changeLevel(next: AnalyticsLevel) {
    setLevel(next)
    setPair(
      initialPair(
        territories[next],
        next === 'city' ? filters.cityId : filters.regionId
      )
    )
  }

  return (
    <div className={styles.comparison}>
      <TerritoryToggle
        value={level}
        onChange={(next) => next !== level && changeLevel(next)}
      />
      {first && second ? (
        <>
          <div className={styles.territoryChoices}>
            <AnalyticsPanel
              title={first.name}
              description={
                first.regionName !== first.name ? first.regionName : undefined
              }
            >
              <AnalyticsSelect
                label="Территория 1"
                options={options.filter(({ id }) => id !== secondId)}
                value={firstId}
                onChange={(id) => id && setPair([id, secondId])}
              />
              {level === 'city' && (
                <Link
                  className={`${styles.textLink} ${styles.passportLink}`}
                  href={cityPassportUrl(first.id, genreId)}
                >
                  Музыкальный паспорт →
                </Link>
              )}
            </AnalyticsPanel>
            <button
              type="button"
              className={styles.control}
              aria-label="Поменять территории местами"
              onClick={() => setPair([secondId, firstId])}
            >
              ⇄
            </button>
            <AnalyticsPanel
              title={second.name}
              description={
                second.regionName !== second.name
                  ? second.regionName
                  : undefined
              }
            >
              <AnalyticsSelect
                label="Территория 2"
                options={options.filter(({ id }) => id !== firstId)}
                value={secondId}
                onChange={(id) => id && setPair([firstId, id])}
              />
              {level === 'city' && (
                <Link
                  className={`${styles.textLink} ${styles.passportLink}`}
                  href={cityPassportUrl(second.id, genreId)}
                >
                  Музыкальный паспорт →
                </Link>
              )}
            </AnalyticsPanel>
          </div>
          <ComparisonCharts
            first={first}
            second={second}
            level={level}
            filters={{ genreId, kind }}
            showShare={showShare}
            onShowShare={setShowShare}
          />
        </>
      ) : (
        <p className={styles.empty}>
          Для сравнения нужны данные хотя бы о двух территориях.
        </p>
      )}
    </div>
  )
}

function ComparisonCharts({
  first,
  second,
  level,
  filters,
  showShare,
  onShowShare,
}: {
  first: AnalyticsTerritory
  second: AnalyticsTerritory
  level: AnalyticsLevel
  filters: ArtistFilters
  showShare: boolean
  onShowShare: (value: boolean) => void
}) {
  const firstFilters = { ...filters, ...territoryFilters(level, first.id) }
  const secondFilters = { ...filters, ...territoryFilters(level, second.id) }
  const query = artistCatalogQuery(filters).toString()
  const load = useCallback(
    (signal: AbortSignal) =>
      compareAnalyticsTerritories(query, level, [first.id, second.id], signal),
    [query, level, first.id, second.id]
  )
  const { result, retry } = useCatalogResource(load)
  if (result.status === 'loading') {
    return (
      <SkeletonStatus
        className={styles.panel}
        label="Загружаем сравнение территорий…"
      >
        <SkeletonRows count={6} height={35} />
      </SkeletonStatus>
    )
  }
  if (result.status === 'error') {
    return (
      <AnalyticsError
        message="Не удалось загрузить сравнение территорий."
        retry={retry}
      />
    )
  }
  const { items, genreAxis } = result.data
  const one = items.find(({ area }) => area.id === first.id)
  const two = items.find(({ area }) => area.id === second.id)
  const metrics = [
    { name: 'Исполнители', one: one?.artistCount, two: two?.artistCount },
    {
      name: 'Музыкальные группы',
      one: one?.artistTypes?.group,
      two: two?.artistTypes?.group,
    },
    {
      name: 'Сольные исполнители',
      one: one?.artistTypes?.person,
      two: two?.artistTypes?.person,
    },
    {
      name: 'Музыкальные жанры',
      one: one?.genres?.distinctGenreCount,
      two: two?.genres?.distinctGenreCount,
    },
  ]
  const metric = showShare ? 'artistShare' : 'artistCount'
  const genreRows = genreAxis.map(({ id, name }, index) => ({
    id,
    name,
    one: one?.genreSeries[index]?.[metric],
    two: two?.genreSeries[index]?.[metric],
  }))
  const genreMax = showShare
    ? 1
    : genreRows.reduce(
        (max, row) => Math.max(max, row.one ?? 0, row.two ?? 0),
        0
      )

  return (
    <>
      <AnalyticsPanel title="Основные показатели">
        <div className={styles.tableScroll}>
          <table
            className={styles.table}
            aria-label="Сравнение территорий по основным показателям"
          >
            <thead>
              <tr>
                <th scope="col">Показатель</th>
                <th scope="col">
                  <Link
                    className={styles.textLink}
                    href={artistCatalogUrl(firstFilters)}
                  >
                    {first.name}
                  </Link>
                </th>
                <th scope="col">
                  <Link
                    className={styles.textLink}
                    href={artistCatalogUrl(secondFilters)}
                  >
                    {second.name}
                  </Link>
                </th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((row) => (
                <ComparisonRow
                  key={row.name}
                  name={row.name}
                  one={row.one}
                  two={row.two}
                  max={Math.max(row.one ?? 0, row.two ?? 0)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </AnalyticsPanel>
      <div className={styles.dashboardGrid}>
        <AnalyticsPanel
          title="Музыкальные жанры"
          description={
            showShare
              ? 'Доля исполнителей жанра в каждой территории'
              : 'Число исполнителей каждого жанра'
          }
          action={
            <div
              className={styles.segmented}
              role="group"
              aria-label="Единицы сравнения"
            >
              <button
                type="button"
                aria-pressed={!showShare}
                onClick={() => onShowShare(false)}
              >
                Количество
              </button>
              <button
                type="button"
                aria-pressed={showShare}
                onClick={() => onShowShare(true)}
              >
                Доля
              </button>
            </div>
          }
        >
          {genreRows.length ? (
            <div className={styles.tableScroll}>
              <table className={styles.table} aria-label="Сравнение по жанрам">
                <thead>
                  <tr>
                    <th scope="col">Жанр</th>
                    <th scope="col">{first.name}</th>
                    <th scope="col">{second.name}</th>
                  </tr>
                </thead>
                <tbody>
                  {genreRows.map((row) => (
                    <ComparisonRow
                      key={row.id}
                      name={row.name}
                      one={row.one}
                      two={row.two}
                      max={genreMax}
                      showShare={showShare}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.empty}>
              По выбранным фильтрам исполнителей нет.
            </p>
          )}
        </AnalyticsPanel>
        <AnalyticsPanel title="Музыкальное сообщество">
          <div className={styles.communityComparison}>
            <div>
              <h3>{first.name}</h3>
              {one?.artistTypes ? (
                <CommunityChart
                  groups={one.artistTypes.group}
                  solo={one.artistTypes.person}
                  unknown={one.artistTypes.unknown}
                />
              ) : (
                <p className={styles.empty}>Данные пока недоступны.</p>
              )}
            </div>
            <div>
              <h3>{second.name}</h3>
              {two?.artistTypes ? (
                <CommunityChart
                  groups={two.artistTypes.group}
                  solo={two.artistTypes.person}
                  unknown={two.artistTypes.unknown}
                />
              ) : (
                <p className={styles.empty}>Данные пока недоступны.</p>
              )}
            </div>
          </div>
        </AnalyticsPanel>
      </div>
    </>
  )
}

function ComparisonRow({
  name,
  one,
  two,
  max,
  showShare = false,
}: {
  name: string
  one?: number | null
  two?: number | null
  max: number
  showShare?: boolean
}) {
  const format = showShare ? formatShare : formatCount
  const hasOne = typeof one === 'number'
  const hasTwo = typeof two === 'number'

  return (
    <tr>
      <th scope="row">{name}</th>
      <td>
        <div className={styles.tableMeasure}>
          <strong>{hasOne ? format(one) : '—'}</strong>
          {hasOne && <CountBar value={one} max={max} />}
        </div>
      </td>
      <td>
        <div className={styles.tableMeasure} data-secondary>
          <strong>{hasTwo ? format(two) : '—'}</strong>
          {hasTwo && <CountBar value={two} max={max} />}
        </div>
      </td>
    </tr>
  )
}
