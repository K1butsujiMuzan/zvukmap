import type { MusicGenre } from '@/shared/types/music-catalog'

import mapStyles from '../MusicMap.module.scss'
import { CatalogCountList } from './CatalogSummary'
import styles from './CatalogSummary.module.scss'

export function CatalogGenreFilter({
  genres,
  artistCount,
  activeGenre,
  onSelect,
  onClear,
}: {
  genres: readonly { genre: MusicGenre; count: number }[]
  artistCount: number
  activeGenre?: MusicGenre
  onSelect: (genre: MusicGenre) => void
  onClear: () => void
}) {
  if (!genres.length && !activeGenre) return null

  const totalGenreEntries = genres.reduce(
    (total, { count }) => total + count,
    0
  )

  return (
    <section className={styles.genreFilter}>
      <div className={mapStyles.resultsSectionHeading}>
        <h2 className={mapStyles.resultsTitle}>Музыкальные жанры</h2>
        {activeGenre && (
          <button type="button" className={styles.clearGenre} onClick={onClear}>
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
            onSelect: () => onSelect(genre),
          }))}
        />
      )}
      {totalGenreEntries > artistCount && (
        <p className={styles.genreNote}>
          Исполнитель может относиться к нескольким жанрам.
        </p>
      )}
    </section>
  )
}
