import type { Artist } from '@/shared/types/music-catalog'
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
