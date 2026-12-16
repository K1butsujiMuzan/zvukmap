import { geoGraticule10, geoNaturalEarth1, geoPath } from 'd3-geo'
import type { Geometry } from 'geojson'

import type { MapPlace } from '@/shared/types/map-place'

import type { MapData, MapDetails } from './data/load-map'

export type MapSize = { width: number; height: number }
export type MapPoint = [number, number]
export type MapBounds = [MapPoint, MapPoint]

export const WORLD_WIDTH = 1000
export const WORLD_HEIGHT = 530

const projection = geoNaturalEarth1()
  .rotate([-12, 0])
  .precision(0.06)
  .fitSize([WORLD_WIDTH, WORLD_HEIGHT], { type: 'Sphere' })
const path = geoPath(projection).digits(3)

export function projectMapPoint(coordinates: MapPoint) {
  return projection(coordinates)
}

export function projectMapLine(coordinates: MapPoint[]) {
  return path({ type: 'LineString', coordinates }) ?? ''
}

function projectArea(geometry: Geometry, label: MapPoint) {
  // The main polygon gives the camera a useful centre for countries with overseas territories.
  const mainPolygon =
    geometry.type === 'MultiPolygon'
      ? { type: 'Polygon' as const, coordinates: geometry.coordinates[0] }
      : geometry

  return {
    path: path(geometry) ?? '',
    bounds: path.bounds(geometry),
    focusBounds: path.bounds(mainPolygon),
    label: projection(label) ?? path.centroid(mainPolygon),
  }
}

function projectCities(cities: MapDetails['cities']) {
  return cities.flatMap(
    ({ id, name, countryCode, regionId, coordinates, rank }) => {
      const position = projection(coordinates)
      if (!position) {
        return []
      }

      const place: MapPlace = { kind: 'city', id, name, countryCode, regionId }
      return [{ place, position, rank }]
    }
  )
}

export function projectWorld(data: MapData) {
  return {
    grid: path(geoGraticule10()) ?? '',
    lakes: path(data.lakes) ?? '',
    countries: data.countries.flatMap(({ id, properties, geometry }) => {
      if (typeof id !== 'string' || !geometry) {
        return []
      }

      const place: MapPlace = {
        kind: 'country',
        id,
        name: properties.name,
        countryCode: id,
      }
      return [
        {
          place,
          rank: properties.rank,
          ...projectArea(geometry, properties.label),
        },
      ]
    }),
    cities: projectCities(data.cities),
  }
}

export function projectDetails(data: MapDetails) {
  return {
    regions: data.regions.flatMap(({ id, properties, geometry }) => {
      if (typeof id !== 'string' || !geometry) {
        return []
      }

      const { name, countryCode, label } = properties
      const place: MapPlace = { kind: 'region', id, name, countryCode }
      return [{ place, ...projectArea(geometry, label) }]
    }),
    cities: projectCities(data.cities),
  }
}

export type World = ReturnType<typeof projectWorld>
export type WorldDetails = ReturnType<typeof projectDetails>

export function fitWorld({ width, height }: MapSize) {
  return Math.min(width / (WORLD_WIDTH + 44), height / (WORLD_HEIGHT + 22))
}
