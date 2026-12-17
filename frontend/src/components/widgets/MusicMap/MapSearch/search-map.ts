import type { CatalogArtist } from '@/shared/types/live-catalog'
import type { MapPlace } from '@/shared/types/map-place'
import type { Artist } from '@/shared/types/music-catalog'
import { normalizeSearch } from '@/utils/normalize-search'

import type { MapBounds, MapPoint, World, WorldDetails } from '../project-map'

type ResultBase = {
  id: string
  name: string
  context: string
}

type PlaceSearchResult = ResultBase & { place: MapPlace } & (
    { kind: 'city'; position: MapPoint } | { kind: 'region'; bounds: MapBounds }
  )

export type MapSearchResult =
  PlaceSearchResult | (ResultBase & { kind: 'artist'; artist: CatalogArtist })

export type SearchCategory = 'all' | MapSearchResult['kind']

type SearchEntry = {
  result: PlaceSearchResult
  name: string
  searchableText: string
}

const placeGroups = [
  { kind: 'city', title: 'Города' },
  { kind: 'region', title: 'Регионы' },
] as const

export const categories = [
  { kind: 'all', title: 'Все' },
  ...placeGroups,
  { kind: 'artist', title: 'Исполнители' },
] as const

export const searchSortOptions = [
  { id: 'relevance', name: 'По соответствию' },
  { id: 'name-asc', name: 'По названию А–Я' },
  { id: 'name-desc', name: 'По названию Я–А' },
] as const

export type SearchSort = (typeof searchSortOptions)[number]['id']

const nameOrder = new Intl.Collator('ru', { numeric: true })

export function makeSearchIndex(
  world: World,
  details: WorldDetails,
  artists: readonly Artist[],
  hasFilters: boolean
): SearchEntry[] {
  const countries = new Map(
    world.countries.map(({ place }) => [place.id, place.name])
  )
  const regions = new Map(
    details.regions.map(({ place }) => [place.id, place.name])
  )
  const matchingCities = new Set(artists.map(({ origin }) => origin.cityId))
  const matchingRegions = new Set(artists.map(({ origin }) => origin.regionId))
  const searchCities = hasFilters
    ? details.cities.filter(({ place }) => matchingCities.has(place.id))
    : details.cities
  const searchRegions = hasFilters
    ? details.regions.filter(({ place }) => matchingRegions.has(place.id))
    : details.regions

  const results: PlaceSearchResult[] = [
    ...searchCities.map(({ place, position }): PlaceSearchResult => {
      const region =
        place.kind === 'city' && place.regionId
          ? regions.get(place.regionId)
          : undefined
      return {
        kind: 'city',
        id: place.id,
        name: place.name,
        context: [
          region !== place.name ? region : undefined,
          countries.get(place.countryCode),
        ]
          .filter(Boolean)
          .join(' · '),
        place,
        position,
      }
    }),
    ...searchRegions.map(({ place, focusBounds }): PlaceSearchResult => ({
      kind: 'region',
      id: place.id,
      name: place.name,
      context: countries.get(place.countryCode) ?? '',
      place,
      bounds: focusBounds,
    })),
  ]

  return results.map((result) => ({
    result,
    name: normalizeSearch(result.name),
    searchableText: normalizeSearch(`${result.name} ${result.context}`),
  }))
}

export function searchMap(
  index: readonly SearchEntry[],
  query: string,
  category: SearchCategory,
  sort: SearchSort
) {
  if (!query) {
    return []
  }

  const terms = query.split(' ')
  const direction = sort === 'name-desc' ? -1 : 1
  const matches = index
    .flatMap(({ result, name, searchableText }) => {
      if (
        (category !== 'all' && result.kind !== category) ||
        !terms.every((term) => searchableText.includes(term))
      ) {
        return []
      }

      const rank =
        name === query
          ? 0
          : name.startsWith(query)
            ? 1
            : terms.every((term) => name.includes(term))
              ? 2
              : 3
      return [{ result, rank }]
    })
    .sort(
      sort === 'relevance'
        ? (a, b) => a.rank - b.rank
        : (a, b) => direction * nameOrder.compare(a.result.name, b.result.name)
    )

  return placeGroups.flatMap(({ kind, title }) => {
    const results = matches
      .filter(({ result }) => result.kind === kind)
      .map(({ result }) => result)
    return results.length ? [{ kind, title, results }] : []
  })
}
