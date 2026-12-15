import type { Artist } from '@/shared/types/music-catalog'

export const MAP_LEVEL_LABELS = {
  city: 'Города',
  region: 'Регионы',
} as const

export const MAP_METRICS = {
  artists: { label: 'Исполнители', countLabel: 'исполнителей' },
  group: { label: 'Музыкальные группы', countLabel: 'групп' },
  solo: { label: 'Сольные исполнители', countLabel: 'сольных исполнителей' },
} as const

export type MapLayerSettings = {
  level: keyof typeof MAP_LEVEL_LABELS
  metric: keyof typeof MAP_METRICS
}

export type MapLayerCounts = {
  counts: ReadonlyMap<string, number>
  maximum: number
}

export const DEFAULT_MAP_LAYER: MapLayerSettings = {
  level: 'city',
  metric: 'artists',
}

export function getMapLayerCounts(
  artists: readonly Artist[],
  { level, metric }: MapLayerSettings
): MapLayerCounts {
  const counts = new Map<string, number>()
  let maximum = 0

  for (const { kind, origin } of artists) {
    if (metric !== 'artists' && kind !== metric) continue

    const id = level === 'city' ? origin.cityId : origin.regionId
    if (!id) continue

    const count = (counts.get(id) ?? 0) + 1
    counts.set(id, count)
    maximum = Math.max(maximum, count)
  }

  return { counts, maximum }
}
