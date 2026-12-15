import Link from 'next/link'
import { useState } from 'react'

import {
  CommunityChart,
  CountBar,
} from '@/components/ui/CatalogCharts/CatalogCharts'
import type { Artist, ArtistFilters } from '@/shared/types/music-catalog'
import { artistCatalogUrl } from '@/utils/artist-catalog-url'
import {
  formatCount,
  formatShare,
  summarizeArtists,
} from '@/utils/catalog-metrics'
import { cityPassportUrl } from '@/utils/city-urls'
import { filterArtists } from '@/utils/filter-artists'

import {
  territoryFilters,
  type Territory,
  type TerritoryLevel,
} from './analytics-data'
import { AnalyticsPanel } from './AnalyticsCharts'
import { AnalyticsSelect, TerritoryToggle } from './AnalyticsControls'

import styles from './Analytics.module.scss'

function initialPair(options: readonly Territory[], firstId?: string) {
  const first = options.find(({ id }) => id === firstId) ?? options.at(0)
  const second = options.find(({ id }) => id !== first?.id)
  return [first?.id, second?.id] as const
}

export function TerritoryComparison({
  artists,
  territories,
  filters,
}: {
  artists: readonly Artist[]
  territories: Record<TerritoryLevel, readonly Territory[]>
  filters: ArtistFilters
}) {
  const initialLevel = filters.regionId && !filters.cityId ? 'region' : 'city'
  const { genreId, kind } = filters
  const [level, setLevel] = useState<TerritoryLevel>(initialLevel)
  const [[firstId, secondId], setPair] = useState(() =>
    initialPair(territories[initialLevel], filters.cityId || filters.regionId)
  )
  const [showShare, setShowShare] = useState(false)
  const options = territories[level]
  const first = options.find(({ id }) => id === firstId)
  const second = options.find(({ id }) => id === secondId)

  function changeLevel(next: TerritoryLevel) {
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
            artists={artists}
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
  artists,
  first,
  second,
  level,
  filters,
  showShare,
  onShowShare,
}: {
  artists: readonly Artist[]
  first: Territory
  second: Territory
  level: TerritoryLevel
  filters: ArtistFilters
  showShare: boolean
  onShowShare: (value: boolean) => void
}) {
  const firstFilters = { ...filters, ...territoryFilters(level, first.id) }
  const secondFilters = { ...filters, ...territoryFilters(level, second.id) }
  const one = summarizeArtists(filterArtists(artists, firstFilters))
  const two = summarizeArtists(filterArtists(artists, secondFilters))
  const metrics = [
    { name: 'Исполнители', one: one.total, two: two.total },
    { name: 'Музыкальные группы', one: one.groups, two: two.groups },
    { name: 'Сольные исполнители', one: one.solo, two: two.solo },
    {
      name: 'Музыкальные жанры',
      one: one.genres.length,
      two: two.genres.length,
    },
  ]
  const firstGenres = new Map(
    one.genres.map(({ genre, count }) => [genre.id, count])
  )
  const secondGenres = new Map(
    two.genres.map(({ genre, count }) => [genre.id, count])
  )
  const genres = new Map(
    [...one.genres, ...two.genres].map(({ genre }) => [genre.id, genre.name])
  )
  const genreRows = [...genres].map(([id, name]) => ({
    name,
    one: firstGenres.get(id) ?? 0,
    two: secondGenres.get(id) ?? 0,
  }))
  genreRows.sort(
    (a, b) =>
      b.one + b.two - a.one - a.two || a.name.localeCompare(b.name, 'ru')
  )
  const genreMax = showShare
    ? 1
    : Math.max(0, ...genreRows.flatMap((row) => [row.one, row.two]))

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
                  max={Math.max(row.one, row.two)}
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
                      key={row.name}
                      name={row.name}
                      one={
                        showShare && one.total ? row.one / one.total : row.one
                      }
                      two={
                        showShare && two.total ? row.two / two.total : row.two
                      }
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
              <CommunityChart groups={one.groups} solo={one.solo} />
            </div>
            <div>
              <h3>{second.name}</h3>
              <CommunityChart groups={two.groups} solo={two.solo} />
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
  one: number
  two: number
  max: number
  showShare?: boolean
}) {
  const format = showShare ? formatShare : formatCount

  return (
    <tr>
      <th scope="row">{name}</th>
      <td>
        <div className={styles.tableMeasure}>
          <strong>{format(one)}</strong>
          <CountBar value={one} max={max} />
        </div>
      </td>
      <td>
        <div className={styles.tableMeasure} data-secondary>
          <strong>{format(two)}</strong>
          <CountBar value={two} max={max} />
        </div>
      </td>
    </tr>
  )
}
