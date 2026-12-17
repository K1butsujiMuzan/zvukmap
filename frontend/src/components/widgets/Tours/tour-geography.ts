import { geoDistance } from 'd3-geo'

import { loadDetails, loadMap } from '../MusicMap/data/load-map'
import {
  projectDetails,
  projectMapPoint,
  projectWorld,
  type MapPoint,
} from '../MusicMap/project-map'

const EARTH_RADIUS_KM = 6371

export type TourCity = {
  id: string
  name: string
  regionId?: string
  regionName?: string
  countryName: string
  coordinates: MapPoint
  position: MapPoint
  rank: number
  artistCount?: number | null
}

export async function loadTourGeography() {
  const [map, details] = await Promise.all([loadMap(), loadDetails()])
  const countries = new Map(
    map.countries.map(({ id, properties }) => [id, properties.name])
  )
  const regions = new Map(
    details.regions.map(({ id, properties }) => [id, properties.name])
  )
  const cities = new Map<string, TourCity>()

  for (const {
    id,
    name,
    regionId,
    countryCode,
    coordinates,
    rank,
  } of details.cities) {
    const position = projectMapPoint(coordinates)
    if (position) {
      cities.set(id, {
        id,
        name,
        regionId,
        regionName: regions.get(regionId),
        countryName: countries.get(countryCode) ?? countryCode,
        coordinates,
        position,
        rank,
      })
    }
  }

  return {
    cities,
    world: projectWorld({ ...map, cities: [] }),
    details: projectDetails({ ...details, cities: [] }),
  }
}

export type TourGeography = Awaited<ReturnType<typeof loadTourGeography>>

export function cityDistance(from: TourCity, to: TourCity) {
  return Math.round(
    geoDistance(from.coordinates, to.coordinates) * EARTH_RADIUS_KM
  )
}

export function describeCity({ name, regionName, countryName }: TourCity) {
  return regionName && regionName !== name
    ? `${regionName} · ${countryName}`
    : countryName
}
