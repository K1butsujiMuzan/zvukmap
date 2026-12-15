import { useState } from 'react'

import type { MusicGenre } from '@/shared/types/music-catalog'

import styles from './MapSearch.module.scss'

export function GenreFilter({
  genres,
  activeGenreId,
  hasError,
  onApply,
  onClear,
  onRetry,
}: {
  genres?: readonly MusicGenre[]
  activeGenreId?: string
  hasError: boolean
  onApply: (genreId?: string) => void
  onClear: () => void
  onRetry: () => void
}) {
  const [draft, setDraft] = useState(activeGenreId ?? '')

  if (hasError) {
    return (
      <div className={styles.status} role="status">
        <p>Не удалось загрузить каталог жанров.</p>
        <button type="button" className={styles.more} onClick={onRetry}>
          Повторить
        </button>
      </div>
    )
  }

  if (!genres) {
    return (
      <p className={styles.status} role="status">
        Загружаем жанры…
      </p>
    )
  }

  return (
    <form
      className={styles.filterForm}
      onSubmit={(event) => {
        event.preventDefault()
        onApply(draft || undefined)
      }}
    >
      <fieldset className={styles.genreOptions}>
        <legend>Жанр</legend>
        {[{ id: '', name: 'Все жанры' }, ...genres].map(({ id, name }) => (
          <label key={id}>
            <input
              type="radio"
              name="map-genre"
              value={id}
              checked={draft === id}
              onChange={() => setDraft(id)}
            />
            {name}
          </label>
        ))}
      </fieldset>
      <div className={styles.filterActions}>
        <button type="submit" className={styles.apply}>
          Применить
        </button>
        <button
          type="button"
          className={styles.more}
          disabled={!draft && !activeGenreId}
          onClick={() => {
            setDraft('')
            onClear()
          }}
        >
          Сбросить
        </button>
      </div>
    </form>
  )
}
