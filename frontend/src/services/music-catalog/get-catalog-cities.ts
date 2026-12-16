import {
  countArtistsByCity,
  rankCatalogCities,
} from '@/components/widgets/MusicMap/data/catalog-geography'
import {
  loadDetails,
  loadMap,
} from '@/components/widgets/MusicMap/data/load-map'

import { getMusicCatalog } from './get-music-catalog'

export type CatalogCitySummary = {
  id: string
  name: string
  countryCode: string
  countryName: string
  regionName?: string
  artistCount: number
  onMap: boolean
}

export async function getCatalogCities() {
  const [catalog, map, details] = await Promise.all([
    getMusicCatalog(),
    loadMap(),
    loadDetails(),
  ])

  const countries = new Map(
    map.countries.map(({ id, properties }) => [id, properties.name])
  )
  const regions = new Map(
    details.regions.map(({ id, properties }) => [id, properties.name])
  )
  const mappedCities = new Set(details.cities.map(({ id }) => id))
  for (const { origin } of catalog.artists) {
    if (origin.regionName) regions.set(origin.regionId, origin.regionName)
  }

  const cities: CatalogCitySummary[] = rankCatalogCities(
    countArtistsByCity(catalog.artists)
  )
    .filter(({ place }) => Boolean(place.id))
    .map(({ place, count }) => ({
      id: place.id,
      name: place.name,
      countryCode: place.countryCode,
      countryName: countries.get(place.countryCode) ?? place.countryCode,
      regionName: regions.get(place.regionId),
      artistCount: count,
      onMap: mappedCities.has(place.id),
    }))

  return { cities, hasDemo: catalog.artists.some(({ isDemo }) => isDemo) }
}
