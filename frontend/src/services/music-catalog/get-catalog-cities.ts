import { loadMapCities } from '@/components/widgets/MusicMap/data/load-map'
import type {
  CatalogCitySummary,
  CatalogPage,
} from '@/shared/types/live-catalog'

import { listCatalogAreas, listCatalogCityCounts } from './live-catalog-api'

export async function getCityDirectoryPage(
  cursor?: string
): Promise<CatalogPage<CatalogCitySummary>> {
  const [page, cities, countries, regions, mapCities] = await Promise.all([
    listCatalogCityCounts(cursor),
    listCatalogAreas('city'),
    listCatalogAreas('country'),
    listCatalogAreas('region'),
    loadMapCities(),
  ])
  const cityById = new Map(cities.map((city) => [city.id, city]))
  const countryNames = new Map(
    countries.map(({ id, countryCode, name }) => [countryCode ?? id, name])
  )
  const regionNames = new Map(regions.map(({ id, name }) => [id, name]))
  const mappedCities = new Set(mapCities.map(({ id }) => id))

  const items = page.items.flatMap(({ id, count, kind }) => {
    const city = cityById.get(id)
    if (kind !== 'city' || !city || count === null || count <= 0) return []

    const countryCode =
      city.countryCode !== id ? (city.countryCode ?? undefined) : undefined
    return [
      {
        id,
        name: city.name,
        countryCode,
        countryName: countryCode
          ? (countryNames.get(countryCode) ?? countryCode)
          : undefined,
        regionName: city.regionId ? regionNames.get(city.regionId) : undefined,
        artistCount: count,
        onMap: mappedCities.has(id),
      },
    ]
  })

  return { items, nextCursor: page.nextCursor }
}
