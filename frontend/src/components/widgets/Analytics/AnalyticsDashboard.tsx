'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useMemo } from 'react'

import { SkeletonRows, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { useCatalogResource } from '@/hooks/useCatalogResource'
import { getAnalyticsOptions } from '@/services/music-catalog/live-catalog-client'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'
import { ARTIST_KIND_OPTIONS } from '@/shared/constants/artist-filters'
import { catalogGenreId } from '@/shared/constants/catalog-ids'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import { analyticsUrl, readAnalyticsTab } from '@/utils/analytics-url'
import { readArtistFilters } from '@/utils/artist-catalog-url'

import { MapIcon } from '../MusicMap/MapIcon'
import { AnalyticsSelect } from './AnalyticsControls'
import { AnalyticsError } from './AnalyticsLoading'
import { AnalyticsOverviewContent } from './AnalyticsOverviewContent'
import { TerritoryComparison } from './TerritoryComparison'

import styles from './Analytics.module.scss'

const tabs = [
  { value: 'overview', name: 'Обзор' },
  { value: 'genres', name: 'География жанров' },
  { value: 'comparison', name: 'Сравнение территорий' },
] as const

export function AnalyticsDashboard() {
  const params = useSearchParams()
  const filters = useMemo((): ArtistFilters => {
    const { genreId, countryCode, regionId, cityId, kind } =
      readArtistFilters(params)
    return {
      genreId: catalogGenreId(genreId),
      countryCode,
      regionId,
      cityId,
      kind,
    }
  }, [params])
  const tab = readAnalyticsTab(params)
  const comparison = tab === 'comparison'
  const { result, retry } = useCatalogResource(getAnalyticsOptions)
  const options = result.status === 'ready' ? result.data : undefined
  const loading = result.status === 'loading'
  const regions = options?.territories.region ?? []
  const cities = options?.territories.city ?? []
  const selectedGenre = options?.genres.find(({ id }) => id === filters.genreId)
  const isFiltered = Object.values(filters).some(Boolean)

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
          options={options?.genres ?? []}
          value={filters.genreId}
          loading={loading}
          onChange={(genreId) => applyFilters({ ...filters, genreId })}
        />
        {!comparison && (
          <>
            <AnalyticsSelect
              label="Регион"
              empty="Все регионы"
              options={
                filters.countryCode
                  ? regions.filter(
                      ({ countryCode }) => countryCode === filters.countryCode
                    )
                  : regions
              }
              value={filters.regionId}
              loading={loading}
              onChange={(regionId) => {
                const cityMatches =
                  !regionId ||
                  cities.some(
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
              options={cities.filter(
                ({ regionId, countryCode }) =>
                  (!filters.regionId || regionId === filters.regionId) &&
                  (!filters.countryCode || countryCode === filters.countryCode)
              )}
              value={filters.cityId}
              loading={loading}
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
      {result.status === 'error' && (
        <AnalyticsError
          message="Не удалось загрузить фильтры и территории."
          retry={retry}
        />
      )}

      {comparison ? (
        options ? (
          <TerritoryComparison
            key={`${filters.cityId ?? ''}:${filters.regionId ?? ''}`}
            territories={options.territories}
            filters={filters}
          />
        ) : (
          loading && (
            <SkeletonStatus
              className={styles.panel}
              label="Загружаем территории для сравнения…"
            >
              <SkeletonRows count={4} height={35} />
            </SkeletonStatus>
          )
        )
      ) : (
        <AnalyticsOverviewContent
          filters={filters}
          overview={tab === 'overview'}
          genreName={selectedGenre?.name}
          cities={cities}
        />
      )}

      <p className={styles.source}>
        <MapIcon name="info" /> Данные музыкального каталога
      </p>
    </main>
  )
}
