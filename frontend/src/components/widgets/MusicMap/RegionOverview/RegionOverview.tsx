import { useMemo } from 'react'

import type { Artist, MusicGenre } from '@/shared/types/music-catalog'
import { countArtistsByGenre } from '@/utils/catalog-metrics'

import {
  CatalogCityRanking,
  CatalogCountList,
  CatalogTotals,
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
  const totalGenreEntries = genres.reduce(
    (total, { count }) => total + count,
    0
  )

  return (
    <>
      <CatalogTotals artists={visibleArtists.length} cities={cities.size} />
      {(genres.length > 0 || activeGenre) && (
        <section className={styles.section}>
          <div className={styles.heading}>
            <h2 className={mapStyles.resultsTitle}>Музыкальные жанры</h2>
            {activeGenre && (
              <button
                type="button"
                className={styles.clear}
                onClick={onClearGenre}
              >
                Сбросить жанр
              </button>
            )}
          </div>
          {genres.length > 0 && (
            <CatalogCountList
              rows={genres.map(({ genre, count }) => ({
                id: genre.id,
                name: genre.name,
                count,
                isSelected: activeGenre?.id === genre.id,
                onSelect: () => onSelectGenre(genre),
              }))}
            />
          )}
          {totalGenreEntries > regionalArtists.length && (
            <p className={styles.note}>
              Исполнитель может относиться к нескольким жанрам.
            </p>
          )}
        </section>
      )}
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
