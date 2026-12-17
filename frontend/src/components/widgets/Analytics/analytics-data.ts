import type { AnalyticsLevel } from '@/shared/types/analytics'
import type { CatalogMapCount } from '@/shared/types/live-catalog'

import { loadMap, loadMapRegions } from '../MusicMap/data/load-map'
import { projectDetails, projectWorld } from '../MusicMap/project-map'

export const territoryLabels = { city: 'Города', region: 'Регионы' } as const

export function territoryFilters(level: AnalyticsLevel, id: string) {
  return level === 'city' ? { cityId: id } : { regionId: id }
}

async function loadGeography() {
  const [world, regions] = await Promise.all([loadMap(), loadMapRegions()])
  const { countries } = projectWorld({ ...world, cities: [] })
  return { worldPath: countries.map(({ path }) => path).join(''), regions }
}

let geography: ReturnType<typeof loadGeography> | undefined

export async function getAnalyticsGeography(counts: CatalogMapCount[]) {
  geography ??= loadGeography().catch((error: unknown) => {
    geography = undefined
    throw error
  })
  const { worldPath, regions } = await geography
  const regionCounts = new Map(counts.map(({ id, count }) => [id, count]))
  const matchingRegions = regions.filter(
    ({ id }) => typeof id === 'string' && regionCounts.has(id)
  )
  const projected = projectDetails({ regions: matchingRegions, cities: [] })
  return {
    worldPath,
    regions: projected.regions.map(({ place, path, label }) => ({
      id: place.id,
      path,
      label,
      count: regionCounts.get(place.id) ?? 0,
    })),
  }
}

export type AnalyticsGeography = Awaited<
  ReturnType<typeof getAnalyticsGeography>
>
