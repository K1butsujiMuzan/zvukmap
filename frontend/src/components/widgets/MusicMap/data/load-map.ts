import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'

import type { MapPlace } from '@/shared/types/map-place'

type Coordinates = [number, number]
type AreaProperties = { name: string; label: Coordinates }
type CountryProperties = AreaProperties & { rank: number }
type RegionProperties = AreaProperties & { countryCode: string }

type Atlas = Topology<{
  countries: GeometryCollection<CountryProperties>
  lakes: GeometryCollection
}> & { cities: CitySource[] }

type RegionAtlas = Topology<{ regions: GeometryCollection<RegionProperties> }>

type CitySource = Omit<Extract<MapPlace, { kind: 'city' }>, 'kind'> & {
  coordinates: Coordinates
  rank: number
}

export async function loadMap() {
  const { default: json } = await import('./atlas.json')
  const atlas = json as unknown as Atlas

  return {
    countries: feature(atlas, atlas.objects.countries).features,
    lakes: feature(atlas, atlas.objects.lakes),
    cities: atlas.cities,
  }
}

export async function loadDetails() {
  const [regions, cities] = await Promise.all([
    loadMapRegions(),
    loadMapCities(),
  ])
  return { regions, cities }
}

export async function loadMapRegions() {
  const { default: regions } = await import('./regions.json')
  const atlas = regions as unknown as RegionAtlas

  return feature(atlas, atlas.objects.regions).features
}

export async function loadMapCities() {
  const { default: cities } = await import('./cities.json')
  return cities as unknown as CitySource[]
}

export type MapData = Awaited<ReturnType<typeof loadMap>>
export type MapDetails = Awaited<ReturnType<typeof loadDetails>>

export async function hasMapCity(id: string) {
  const cities = await loadMapCities()
  return cities.some((city) => city.id === id)
}
