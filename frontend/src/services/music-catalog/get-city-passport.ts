import {
  loadDetails,
  loadMap,
} from '@/components/widgets/MusicMap/data/load-map'
import { getCatalogCityPassport } from './live-catalog-api'

export async function getCityPassport(cityId: string) {
  const passport = await getCatalogCityPassport(cityId)
  if (!passport) return

  const { area, stats } = passport
  const [map, details] = await Promise.all([loadMap(), loadDetails()])

  const city = details.cities.find(({ id }) => id === area.id)
  const countryCode =
    area.countryCode && area.countryCode !== area.id
      ? area.countryCode
      : city?.countryCode
  const regionId =
    area.regionId ??
    (area.parent?.kind === 'region' ? area.parent.id : undefined) ??
    city?.regionId
  const region = details.regions.find(({ id }) => id === regionId)
  const country = map.countries.find(({ id }) => id === countryCode)

  return {
    id: area.id,
    name: area.name,
    countryCode,
    regionName: region?.properties.name,
    countryName: country?.properties.name ?? countryCode,
    coordinates: area.coordinates ?? city?.coordinates,
    isOnMap: Boolean(city),
    country,
    region,
    stats,
  }
}

export type CityPassportData = NonNullable<
  Awaited<ReturnType<typeof getCityPassport>>
>
