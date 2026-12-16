import type { Artist, MusicGenre } from '@/shared/types/music-catalog'

const countFormat = new Intl.NumberFormat('ru-RU')
const shareFormat = new Intl.NumberFormat('ru-RU', {
  style: 'percent',
  maximumFractionDigits: 1,
})

export const formatCount = (value: number) => countFormat.format(value)
export const formatShare = (value: number) => shareFormat.format(value)

export function formatTrackDuration(seconds?: number) {
  if (seconds === undefined) return '—'
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function summarizeArtists(artists: readonly Artist[]) {
  const groups = artists.filter(({ kind }) => kind === 'group').length
  return {
    total: artists.length,
    groups,
    solo: artists.length - groups,
    genres: countArtistsByGenre(artists),
  }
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
