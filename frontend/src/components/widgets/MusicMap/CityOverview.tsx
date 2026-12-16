import { useMemo } from 'react'

import type { Artist, MusicGenre } from '@/shared/types/music-catalog'
import { countArtistsByGenre, summarizeArtists } from '@/utils/catalog-metrics'

import { CatalogGenreFilter } from './CatalogSummary/CatalogGenreFilter'
import { CatalogStats } from './CatalogSummary/CatalogSummary'

export function CityOverview({
  visibleArtists,
  artistsForGenres,
  activeGenre,
  onSelectGenre,
  onClearGenre,
}: {
  visibleArtists: readonly Artist[]
  artistsForGenres: readonly Artist[]
  activeGenre?: MusicGenre
  onSelectGenre: (genre: MusicGenre) => void
  onClearGenre: () => void
}) {
  const stats = useMemo(
    () => summarizeArtists(visibleArtists),
    [visibleArtists]
  )
  const genres = useMemo(
    () =>
      artistsForGenres === visibleArtists
        ? stats.genres
        : countArtistsByGenre(artistsForGenres),
    [artistsForGenres, stats.genres, visibleArtists]
  )

  return (
    <>
      <CatalogStats
        items={[
          { label: 'Исполнители', value: stats.total },
          { label: 'Музыкальные группы', value: stats.groups },
          { label: 'Сольные исполнители', value: stats.solo },
          { label: 'Музыкальные жанры', value: stats.genres.length },
        ]}
      />
      <CatalogGenreFilter
        genres={genres}
        artistCount={artistsForGenres.length}
        activeGenre={activeGenre}
        onSelect={onSelectGenre}
        onClear={onClearGenre}
      />
    </>
  )
}
