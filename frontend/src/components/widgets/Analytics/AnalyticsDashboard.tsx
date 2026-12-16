'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'

import {
  CommunityChart,
  CountBar,
} from '@/components/ui/CatalogCharts/CatalogCharts'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'
import { ARTIST_KIND_OPTIONS } from '@/shared/constants/artist-filters'
import type { ArtistFilters, MusicCatalog } from '@/shared/types/music-catalog'
import { analyticsUrl, readAnalyticsTab } from '@/utils/analytics-url'
import { artistCatalogUrl, readArtistFilters } from '@/utils/artist-catalog-url'
import { formatCount, summarizeArtists } from '@/utils/catalog-metrics'
import { filterArtists } from '@/utils/filter-artists'

import { MapIcon } from '../MusicMap/MapIcon'
import { rankTerritories, type TerritoryLevel } from './analytics-data'
import type { AnalyticsGeography } from './Analytics'
import {
  AnalyticsPanel,
  GeographyChart,
  TerritoryRanking,
} from './AnalyticsCharts'
import { AnalyticsSelect } from './AnalyticsControls'
import { TerritoryComparison } from './TerritoryComparison'

import styles from './Analytics.module.scss'

const tabs = [
  { value: 'overview', name: 'Обзор' },
  { value: 'genres', name: 'География жанров' },
  { value: 'comparison', name: 'Сравнение территорий' },
] as const

export function AnalyticsDashboard({
  catalog,
  geography,
}: {
  catalog: MusicCatalog
  geography: AnalyticsGeography
}) {
  const params = useSearchParams()
  const filters = useMemo(() => readArtistFilters(params), [params])
  const tab = readAnalyticsTab(params)
  const comparison = tab === 'comparison'
  const overview = tab === 'overview'
  const [rankingLevel, setRankingLevel] = useState<TerritoryLevel>('city')
  const territories = useMemo(
    () => ({
      city: rankTerritories(catalog.artists, 'city'),
      region: rankTerritories(catalog.artists, 'region'),
    }),
    [catalog.artists]
  )
  const artists = filterArtists(catalog.artists, filters)
  const { total, groups, solo, genres } = summarizeArtists(artists)
  const cities = rankTerritories(artists, 'city')
  const regions = rankTerritories(artists, 'region')
  const selectedGenre = catalog.genres.find(({ id }) => id === filters.genreId)
  const isFiltered = Boolean(
    filters.genreId || filters.regionId || filters.cityId || filters.kind
  )
  const stats = [
    { title: 'Исполнители', value: total, icon: 'artists' },
    { title: 'Музыкальные жанры', value: genres.length, icon: 'analytics' },
    { title: 'Города', value: cities.length, icon: 'location' },
    { title: 'Регионы', value: regions.length, icon: 'map' },
  ] as const

  function applyFilters(next: ArtistFilters) {
    const url = analyticsUrl({ ...next, tab })
    if (url !== `${window.location.pathname}${window.location.search}`) {
      window.history.pushState(null, '', url)
    }
  }

  return (
    <main className={styles.page}>
      <header className={styles.pageHeader}>
        <div>
          <h1>Музыкальная аналитика</h1>
          <p>Жанры, музыкальные сообщества и география исполнителей</p>
        </div>
        <Link className={styles.control} href={PAGES_CONFIG.MAIN}>
          <MapIcon name="map" />
          Открыть карту <span aria-hidden="true">→</span>
        </Link>
      </header>

      <nav className={styles.tabs} aria-label="Разделы аналитики">
        {tabs.map(({ value, name }) => (
          <Link
            key={value}
            href={analyticsUrl({ ...filters, tab: value })}
            scroll={false}
            aria-current={tab === value ? 'page' : undefined}
          >
            {name}
          </Link>
        ))}
      </nav>

      <div className={styles.filters}>
        <AnalyticsSelect
          label="Музыкальный жанр"
          empty="Все жанры"
          options={catalog.genres}
          value={filters.genreId}
          onChange={(genreId) => applyFilters({ ...filters, genreId })}
        />
        {!comparison && (
          <>
            <AnalyticsSelect
              label="Регион"
              empty="Все регионы"
              options={territories.region}
              value={filters.regionId}
              onChange={(regionId) => {
                const cityMatches =
                  !regionId ||
                  territories.city.some(
                    ({ id, regionId: cityRegion }) =>
                      id === filters.cityId && cityRegion === regionId
                  )
                applyFilters({
                  ...filters,
                  regionId,
                  cityId: cityMatches ? filters.cityId : undefined,
                })
              }}
            />
            <AnalyticsSelect
              label="Город"
              empty="Все города"
              options={territories.city.filter(
                ({ regionId }) =>
                  !filters.regionId || regionId === filters.regionId
              )}
              value={filters.cityId}
              onChange={(cityId) => applyFilters({ ...filters, cityId })}
            />
          </>
        )}
        <AnalyticsSelect
          label="Тип исполнителя"
          empty="Все исполнители"
          options={ARTIST_KIND_OPTIONS}
          value={filters.kind}
          onChange={(value) =>
            applyFilters({
              ...filters,
              kind: ARTIST_KIND_OPTIONS.find(({ id }) => id === value)?.id,
            })
          }
        />
        {isFiltered && (
          <button
            className={styles.control}
            type="button"
            onClick={() => applyFilters({})}
          >
            Сбросить фильтры
          </button>
        )}
      </div>

      {comparison ? (
        <TerritoryComparison
          key={`${filters.cityId ?? ''}:${filters.regionId ?? ''}`}
          artists={catalog.artists}
          territories={territories}
          filters={filters}
        />
      ) : (
        <>
          <dl className={styles.stats}>
            {stats.map(({ title, value, icon }) => (
              <div key={title}>
                <MapIcon name={icon} />
                <dt>{title}</dt>
                <dd>{formatCount(value)}</dd>
              </div>
            ))}
          </dl>
          {total ? (
            <div className={styles.dashboardGrid}>
              <AnalyticsPanel
                title={overview ? 'Музыкальная география' : 'География жанров'}
                description={
                  selectedGenre
                    ? `${selectedGenre.name} · распределение по регионам`
                    : 'Распределение исполнителей по регионам мира'
                }
                action={
                  <Link
                    className={styles.textLink}
                    href={
                      overview ? PAGES_CONFIG.MAIN : artistCatalogUrl(filters)
                    }
                  >
                    {overview ? 'Подробнее на карте' : 'Все в каталоге'}{' '}
                    <span aria-hidden="true">→</span>
                  </Link>
                }
              >
                <GeographyChart geography={geography} regions={regions} />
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
                  <ul className={styles.genreList}>
                    {genres.slice(0, 8).map(({ genre, count }) => (
                      <li key={genre.id}>
                        <Link
                          className={styles.textLink}
                          href={analyticsUrl({
                            ...filters,
                            tab: 'genres',
                            genreId: genre.id,
                          })}
                          scroll={false}
                        >
                          {genre.name}
                        </Link>
                        <CountBar value={count} max={genres[0].count} />
                        <strong>{formatCount(count)}</strong>
                      </li>
                    ))}
                  </ul>
                  <p className={styles.note}>
                    Исполнитель может относиться к нескольким жанрам.
                  </p>
                </AnalyticsPanel>
              )}
              <TerritoryRanking
                rows={(rankingLevel === 'city' ? cities : regions).slice(0, 8)}
                level={rankingLevel}
                onLevelChange={setRankingLevel}
                filters={filters}
              />
              {overview && (
                <AnalyticsPanel title="Музыкальное сообщество">
                  <CommunityChart groups={groups} solo={solo} />
                </AnalyticsPanel>
              )}
            </div>
          ) : (
            <p className={styles.empty} role="status">
              По выбранным фильтрам исполнителей нет.
            </p>
          )}
        </>
      )}

      <p className={styles.source}>
        <MapIcon name="info" />{' '}
        {catalog.artists.some(({ isDemo }) => isDemo)
          ? 'Каталог содержит демонстрационные данные'
          : 'Данные музыкального каталога'}
      </p>
    </main>
  )
}
