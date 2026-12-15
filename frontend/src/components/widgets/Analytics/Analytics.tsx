import { Suspense } from 'react'

import { getMusicCatalog } from '@/services/music-catalog/get-music-catalog'
import type { Artist } from '@/shared/types/music-catalog'

import { loadDetails, loadMap } from '../MusicMap/data/load-map'
import { projectDetails, projectWorld } from '../MusicMap/project-map'
import { AnalyticsDashboard } from './AnalyticsDashboard'

import styles from './Analytics.module.scss'

export async function Analytics() {
  const catalog = await getMusicCatalog()
  const geography = await getGeography(catalog.artists)

  return (
    <Suspense
      fallback={
        <p className={styles.empty} role="status">
          Загружаем аналитику…
        </p>
      }
    >
      <AnalyticsDashboard catalog={catalog} geography={geography} />
    </Suspense>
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
