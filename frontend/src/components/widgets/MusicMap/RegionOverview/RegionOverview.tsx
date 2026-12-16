import { useMemo } from 'react'

import type { Artist, MusicGenre } from '@/shared/types/music-catalog'
import { countArtistsByGenre } from '@/utils/catalog-metrics'

import { CatalogGenreFilter } from '../CatalogSummary/CatalogGenreFilter'
import {
  CatalogCityRanking,
  CatalogStats,
} from '../CatalogSummary/CatalogSummary'
import { countArtistsByCity } from '../data/catalog-geography'
import type { CatalogCity } from '../data/catalog-geography'

import mapStyles from '../MusicMap.module.scss'
import styles from './RegionOverview.module.scss'

export function RegionOverview({
  regionalArtists,
  visibleArtists,
  activeGenre,
  onSelectGenre,
  onClearGenre,
  onSelectCity,
}: {
  regionalArtists: readonly Artist[]
  visibleArtists: readonly Artist[]
  activeGenre?: MusicGenre
  onSelectGenre: (genre: MusicGenre) => void
  onClearGenre: () => void
  onSelectCity: (city: CatalogCity) => void
}) {
  const genres = useMemo(
    () => countArtistsByGenre(regionalArtists),
    [regionalArtists]
  )
  const cities = useMemo(
    () => countArtistsByCity(visibleArtists),
    [visibleArtists]
  )
  return (
    <>
      <CatalogStats
        items={[
          { label: 'Исполнители', value: visibleArtists.length },
          { label: 'Города', value: cities.size },
        ]}
      />
      <CatalogGenreFilter
        genres={genres}
        artistCount={regionalArtists.length}
        activeGenre={activeGenre}
        onSelect={onSelectGenre}
        onClear={onClearGenre}
      />
      {cities.size > 0 && (
        <section className={styles.section}>
          <h2 className={mapStyles.resultsTitle}>Города каталога</h2>
          <CatalogCityRanking
            key={activeGenre?.id}
            cities={cities}
            onSelectCity={onSelectCity}
          />
        </section>
      )}
    </>
  )
}
