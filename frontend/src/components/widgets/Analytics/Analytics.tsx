import { Suspense } from 'react'

import {
  Skeleton,
  SkeletonRows,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'
import { getMusicCatalog } from '@/services/music-catalog/get-music-catalog'
import type { Artist } from '@/shared/types/music-catalog'

import { loadDetails, loadMap } from '../MusicMap/data/load-map'
import { projectDetails, projectWorld } from '../MusicMap/project-map'
import { AnalyticsDashboard } from './AnalyticsDashboard'

import styles from './Analytics.module.scss'

export function Analytics() {
  return (
    <Suspense fallback={<AnalyticsSkeleton />}>
      <AnalyticsData />
    </Suspense>
  )
}

async function AnalyticsData() {
  const catalog = await getMusicCatalog()
  const geography = await getGeography(catalog.artists)

  return <AnalyticsDashboard catalog={catalog} geography={geography} />
}

function AnalyticsSkeleton() {
  return (
    <SkeletonStatus className={styles.page} label="Загружаем аналитику…">
      <div className={styles.pageHeader}>
        <Skeleton width="min(380px, 78%)" height={40} />
        <Skeleton width={133} height={39} />
      </div>
      <div className={styles.tabs}>
        {[98, 137, 161].map((width) => (
          <Skeleton key={width} width={width} height={34} />
        ))}
      </div>
      <div className={styles.filters}>
        {[0, 1, 2, 3].map((item) => (
          <Skeleton height={40} key={item} />
        ))}
      </div>
      <div className={styles.stats}>
        {[0, 1, 2, 3].map((item) => (
          <Skeleton height={78} key={item} />
        ))}
      </div>
      <div className={styles.dashboardGrid}>
        <div className={styles.panel}>
          <Skeleton height={238} />
        </div>
        <div className={styles.panel}>
          <SkeletonRows count={6} height={29} />
        </div>
      </div>
    </SkeletonStatus>
  )
}

async function getGeography(artists: readonly Artist[]) {
  const ids = new Set(artists.map(({ origin }) => origin.regionId))
  const [world, details] = await Promise.all([loadMap(), loadDetails()])
  const { countries } = projectWorld({ ...world, cities: [] })
  const { regions } = projectDetails({
    regions: details.regions.filter(
      ({ id }) => typeof id === 'string' && ids.has(id)
    ),
    cities: [],
  })

  return {
    worldPath: countries.map(({ path }) => path).join(''),
    regions: regions.map(({ place, path, label }) => ({
      id: place.id,
      path,
      label,
    })),
  }
}

export type AnalyticsGeography = Awaited<ReturnType<typeof getGeography>>
