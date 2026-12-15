import type { Artist } from '@/shared/types/music-catalog'

import { countArtistsByGenre } from '../MusicMap/data/catalog-geography'

export type TerritoryLevel = 'city' | 'region'

export type Territory = {
  id: string
  name: string
  regionId?: string
  regionName?: string
  count: number
}

const countFormat = new Intl.NumberFormat('ru-RU')
const shareFormat = new Intl.NumberFormat('ru-RU', {
  style: 'percent',
  maximumFractionDigits: 1,
})

export const formatCount = (value: number) => countFormat.format(value)
export const formatShare = (value: number) => shareFormat.format(value)

export const territoryLabels = { city: 'Города', region: 'Регионы' } as const

export function summarizeArtists(artists: readonly Artist[]) {
  const groups = artists.filter(({ kind }) => kind === 'group').length
  return {
    total: artists.length,
    groups,
    solo: artists.length - groups,
    genres: countArtistsByGenre(artists),
  }
}

export function rankTerritories(
  artists: readonly Artist[],
  level: TerritoryLevel
) {
  const counts = new Map<string, Territory>()

  for (const { origin } of artists) {
    const regionName = origin.regionName || origin.regionId
    const id = level === 'city' ? origin.cityId : origin.regionId
    if (!id) continue

    const territory = counts.get(id)
    if (territory) {
      territory.count += 1
    } else {
      counts.set(id, {
        id,
        name: level === 'city' ? origin.cityName : regionName,
        regionId: level === 'city' ? origin.regionId : undefined,
        regionName: level === 'city' ? regionName : undefined,
        count: 1,
      })
    }
  }

  return [...counts.values()].sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ru')
  )
}

export function territoryFilters(level: TerritoryLevel, id: string) {
  return level === 'city' ? { cityId: id } : { regionId: id }
}
