import type { MapPlace } from '@/shared/types/map-place'
import type { Artist, MusicGenre } from '@/shared/types/music-catalog'

export type CatalogCity = {
  place: Extract<MapPlace, { kind: 'city' }>
  count: number
}

export function countArtistsByCity(artists: readonly Artist[]) {
  const cities = new Map<string, CatalogCity>()

  for (const { origin } of artists) {
    const city = cities.get(origin.cityId)
    if (city) {
      city.count += 1
    } else {
      cities.set(origin.cityId, {
        place: {
          kind: 'city',
          id: origin.cityId,
          name: origin.cityName,
          countryCode: origin.countryCode,
          regionId: origin.regionId,
        },
        count: 1,
      })
    }
  }

  return cities
}

export function getArtistsAtPlace(artists: readonly Artist[], place: MapPlace) {
  switch (place.kind) {
    case 'city':
      return artists.filter(({ origin }) => origin.cityId === place.id)
    case 'region':
      return artists.filter(({ origin }) => origin.regionId === place.id)
    case 'country':
      return artists.filter(
        ({ origin }) => origin.countryCode === place.countryCode
      )
  }
}

export function rankCatalogCities(cities: ReadonlyMap<string, CatalogCity>) {
  return [...cities.values()].sort(
    (a, b) =>
      b.count - a.count || a.place.name.localeCompare(b.place.name, 'ru')
  )
}

export function countArtistsByGenre(artists: readonly Artist[]) {
  const counts = new Map<string, { genre: MusicGenre; count: number }>()

  for (const artist of artists) {
    const genres = new Map(artist.genres.map((genre) => [genre.id, genre]))
    for (const genre of genres.values()) {
      const current = counts.get(genre.id)
      if (current) {
        current.count += 1
      } else {
        counts.set(genre.id, { genre, count: 1 })
      }
    }
  }

  return [...counts.values()].sort(
    (a, b) =>
      b.count - a.count || a.genre.name.localeCompare(b.genre.name, 'ru')
  )
}
