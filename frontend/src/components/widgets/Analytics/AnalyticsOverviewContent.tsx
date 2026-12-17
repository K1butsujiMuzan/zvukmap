import Link from 'next/link'
import { useCallback, useState } from 'react'

import {
  CommunityChart,
  CountBar,
} from '@/components/ui/CatalogCharts/CatalogCharts'
import {
  Skeleton,
  SkeletonRows,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'
import { useCatalogResource } from '@/hooks/useCatalogResource'
import {
  getAnalyticsOverview,
  getAnalyticsRankings,
  getAnalyticsRegionCounts,
} from '@/services/music-catalog/live-catalog-client'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'
import type {
  AnalyticsLevel,
  AnalyticsTerritory,
} from '@/shared/types/analytics'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import { analyticsUrl } from '@/utils/analytics-url'
import {
  artistCatalogQuery,
  artistCatalogUrl,
} from '@/utils/artist-catalog-url'
import { formatCount } from '@/utils/catalog-metrics'

import { MapIcon } from '../MusicMap/MapIcon'
import { getAnalyticsGeography } from './analytics-data'
import {
  AnalyticsPanel,
  GeographyChart,
  TerritoryRanking,
} from './AnalyticsCharts'
import { AnalyticsError, OverviewSkeleton } from './AnalyticsLoading'

import styles from './Analytics.module.scss'

export function AnalyticsOverviewContent({
  filters,
  overview,
  genreName,
  cities,
}: {
  filters: ArtistFilters
  overview: boolean
  genreName?: string
  cities: readonly AnalyticsTerritory[]
}) {
  const [rankingLevel, setRankingLevel] = useState<AnalyticsLevel>('city')
  const query = artistCatalogQuery(filters).toString()
  const load = useCallback(
    (signal: AbortSignal) => getAnalyticsOverview(query, signal),
    [query]
  )
  const { result, retry } = useCatalogResource(load)
  if (result.status === 'loading') return <OverviewSkeleton />
  if (result.status === 'error') {
    return (
      <AnalyticsError
        message="Не удалось загрузить показатели аналитики."
        retry={retry}
      />
    )
  }

  const { artistCount, artistTypes, geography, genres } = result.data
  const stats = [
    { title: 'Исполнители', value: artistCount, icon: 'artists' },
    {
      title: 'Музыкальные жанры',
      value: genres?.distinctGenreCount,
      icon: 'analytics',
    },
    { title: 'Города', value: geography?.cities, icon: 'location' },
    { title: 'Регионы', value: geography?.regions, icon: 'map' },
  ] as const
  const topGenres = genres?.items.slice(0, 8) ?? []

  return (
    <>
      <dl className={styles.stats}>
        {stats.map(({ title, value, icon }) => (
          <div key={title}>
            <MapIcon name={icon} />
            <dt>{title}</dt>
            <dd>{typeof value === 'number' ? formatCount(value) : '—'}</dd>
          </div>
        ))}
      </dl>
      {artistCount ? (
        <div className={styles.dashboardGrid}>
          <AnalyticsPanel
            title={overview ? 'Музыкальная география' : 'География жанров'}
            description={
              genreName
                ? `${genreName} · распределение по регионам`
                : 'Распределение исполнителей по регионам мира'
            }
            action={
              <Link
                className={styles.textLink}
                href={overview ? PAGES_CONFIG.MAIN : artistCatalogUrl(filters)}
              >
                {overview ? 'Подробнее на карте' : 'Все в каталоге'}{' '}
                <span aria-hidden="true">→</span>
              </Link>
            }
          >
            <LiveGeography query={query} />
          </AnalyticsPanel>
          {overview && (
            <AnalyticsPanel
              title="Музыкальные жанры"
              description="Наиболее представленные направления"
              action={
                <Link
                  className={styles.textLink}
                  href={analyticsUrl({ ...filters, tab: 'genres' })}
                  scroll={false}
                >
                  География жанров <span aria-hidden="true">→</span>
                </Link>
              }
            >
              {topGenres.length > 0 ? (
                <>
                  <ul className={styles.genreList}>
                    {topGenres.map(({ id, name, artistCount }) => (
                      <li key={id}>
                        <Link
                          className={styles.textLink}
                          href={analyticsUrl({
                            ...filters,
                            tab: 'genres',
                            genreId: id,
                          })}
                          scroll={false}
                        >
                          {name}
                        </Link>
                        <CountBar
                          value={artistCount}
                          max={topGenres[0].artistCount}
                        />
                        <strong>{formatCount(artistCount)}</strong>
                      </li>
                    ))}
                  </ul>
                  <p className={styles.note}>
                    Исполнитель может относиться к нескольким жанрам.
                  </p>
                </>
              ) : (
                <p className={styles.empty}>
                  Жанры исполнителей пока не указаны.
                </p>
              )}
            </AnalyticsPanel>
          )}
          <LiveRanking
            query={query}
            cities={cities}
            filters={filters}
            level={rankingLevel}
            onLevelChange={setRankingLevel}
          />
          {overview && (
            <AnalyticsPanel title="Музыкальное сообщество">
              {artistTypes ? (
                <CommunityChart
                  groups={artistTypes.group}
                  solo={artistTypes.person}
                  unknown={artistTypes.unknown}
                />
              ) : (
                <p className={styles.empty}>
                  Распределение по типам исполнителей пока недоступно.
                </p>
              )}
            </AnalyticsPanel>
          )}
        </div>
      ) : (
        <p className={styles.empty} role="status">
          {artistCount === 0
            ? 'По выбранным фильтрам исполнителей нет.'
            : 'По выбранной территории пока нет данных.'}
        </p>
      )}
    </>
  )
}

function LiveGeography({ query }: { query: string }) {
  const load = useCallback(
    async (signal: AbortSignal) => {
      const counts = await getAnalyticsRegionCounts(query, signal)
      signal.throwIfAborted()
      return getAnalyticsGeography(counts)
    },
    [query]
  )
  const { result, retry } = useCatalogResource(load)
  if (result.status === 'loading') {
    return (
      <SkeletonStatus label="Загружаем географию…">
        <Skeleton height={238} />
      </SkeletonStatus>
    )
  }
  if (result.status === 'error') {
    return (
      <AnalyticsError
        message="Не удалось загрузить карту аналитики."
        retry={retry}
      />
    )
  }
  return <GeographyChart geography={result.data} />
}

function LiveRanking({
  query,
  cities,
  level,
  filters,
  onLevelChange,
}: {
  query: string
  cities: readonly AnalyticsTerritory[]
  level: AnalyticsLevel
  filters: ArtistFilters
  onLevelChange: (level: AnalyticsLevel) => void
}) {
  const load = useCallback(
    (signal: AbortSignal) => getAnalyticsRankings(query, level, signal),
    [query, level]
  )
  const { result, retry } = useCatalogResource(load)
  const rows =
    result.status === 'ready'
      ? result.data.items.map(({ area, artistCount }) => ({
          ...area,
          count: artistCount,
          regionName:
            level === 'city'
              ? cities.find(({ id }) => id === area.id)?.regionName
              : undefined,
        }))
      : []
  return (
    <TerritoryRanking
      rows={rows}
      level={level}
      onLevelChange={onLevelChange}
      filters={filters}
      fallback={
        result.status === 'loading' ? (
          <SkeletonStatus label="Загружаем рейтинг территорий…">
            <SkeletonRows count={6} height={29} />
          </SkeletonStatus>
        ) : result.status === 'error' ? (
          <AnalyticsError
            message="Не удалось загрузить рейтинг территорий."
            retry={retry}
          />
        ) : undefined
      }
    />
  )
}
