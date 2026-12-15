import {
  ARTIST_AVAILABILITY_FILTERS,
  ARTIST_KIND_OPTIONS,
} from '@/shared/constants/artist-filters'
import type {
  Artist,
  ArtistFilters,
  MusicCatalog,
} from '@/shared/types/music-catalog'
import { normalizeSearch } from '@/utils/normalize-search'

export function searchArtists(artists: readonly Artist[], query: string) {
  const words = normalizeSearch(query).split(' ').filter(Boolean)

  if (!words.length) {
    return artists
  }

  return artists.filter(({ name, origin, genres }) => {
    const searchable = normalizeSearch(
      [
        name,
        origin.cityName,
        origin.regionName,
        ...genres.map((genre) => genre.name),
      ].join(' ')
    )
    return words.every((word) => searchable.includes(word))
  })
}

export function getActiveArtistFilters(
  catalog: MusicCatalog,
  filters: ArtistFilters
) {
  const { genreId, regionId, cityId, kind } = filters
  const region = catalog.artists.find(
    ({ origin }) => origin.regionId === regionId
  )?.origin
  const city = catalog.artists.find(
    ({ origin }) => origin.cityId === cityId
  )?.origin

  const fields: { key: keyof ArtistFilters; label?: string }[] = [
    {
      key: 'genreId',
      label: catalog.genres.find(({ id }) => id === genreId)?.name ?? genreId,
    },
    {
      key: 'regionId',
      label: regionId
        ? `Регион · ${region?.regionName || regionId}`
        : undefined,
    },
    {
      key: 'cityId',
      label: cityId ? `Город · ${city?.cityName || cityId}` : undefined,
    },
    {
      key: 'kind',
      label: ARTIST_KIND_OPTIONS.find(({ id }) => id === kind)?.name,
    },
    ...ARTIST_AVAILABILITY_FILTERS.map(({ key, label }) => ({
      key,
      label: filters[key] ? label : undefined,
    })),
  ]

  return fields.flatMap(({ key, label }) => (label ? [{ key, label }] : []))
}
