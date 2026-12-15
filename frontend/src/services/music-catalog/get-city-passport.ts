import {
  loadDetails,
  loadMap,
} from '@/components/widgets/MusicMap/data/load-map'
import { filterArtists } from '@/utils/filter-artists'

import { getMusicCatalog } from './get-music-catalog'

export async function getCityPassport(cityId: string) {
  const [catalog, map, details] = await Promise.all([
    getMusicCatalog(),
    loadMap(),
    loadDetails(),
  ])

  const artists = filterArtists(catalog.artists, { cityId })
  const origin = artists[0]?.origin
  const city = details.cities.find(({ id }) => id === cityId)
  const name = origin?.cityName ?? city?.name
  if (!name) return null

  const countryCode = city?.countryCode ?? origin?.countryCode
  const regionId = city?.regionId ?? origin?.regionId
  const region = details.regions.find(({ id }) => id === regionId)
  const country = map.countries.find(({ id }) => id === countryCode)

  return {
    id: cityId,
    name,
    regionName: origin?.regionName ?? region?.properties.name,
    countryName: country?.properties.name ?? countryCode,
    coordinates: city?.coordinates,
    country,
    region,
    artists,
  }
}

export type CityPassportData = NonNullable<
  Awaited<ReturnType<typeof getCityPassport>>
>
