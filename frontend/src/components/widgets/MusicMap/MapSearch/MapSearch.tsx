import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

import type { World, WorldDetails } from '../project-map'
import {
  categories,
  makeSearchIndex,
  normalizeSearch,
  searchMap,
} from './search-map'
import type { MapSearchResult, SearchCategory } from './search-map'

import styles from './MapSearch.module.scss'

const PAGE_SIZE = 8

type Props = {
  world?: World
  details?: WorldDetails
  isOpen: boolean
  isHidden: boolean
  hasError: boolean
  onOpenChange: (open: boolean) => void
  onSelect: (result: MapSearchResult) => void
  onRetry: () => void
}

export function MapSearch({
  world,
  details,
  isOpen,
  isHidden,
  hasError,
  onOpenChange,
  onSelect,
  onRetry,
}: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<SearchCategory>('all')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const trigger = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const resultsViewport = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const panelIsVisible = isOpen && !isHidden

  useEffect(() => {
    if (panelIsVisible) {
      input.current?.focus()
    }
  }, [panelIsVisible])

  const index = useMemo(
    () => (world && details ? makeSearchIndex(world, details) : undefined),
    [world, details]
  )
  const normalizedQuery = normalizeSearch(query)
  const sections = useMemo(
    () =>
      panelIsVisible && index
        ? searchMap(index, normalizedQuery, category)
        : [],
    [category, index, normalizedQuery, panelIsVisible]
  )

  function closePanel() {
    onOpenChange(false)
    trigger.current?.focus()
  }

  function handleEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && isOpen) {
      event.stopPropagation()
      closePanel()
    }
  }

  function changeQuery(value: string) {
    setQuery(value)
    setLimit(PAGE_SIZE)
    if (resultsViewport.current) {
      resultsViewport.current.scrollTop = 0
    }
  }

  if (isHidden) {
    return null
  }

  const resultCount = sections.reduce(
    (total, { results }) => total + results.length,
    0
  )

  return (
    <div className={styles.search} onKeyDown={handleEscape}>
      <button
        ref={trigger}
        type="button"
        className={styles.trigger}
        aria-label="Поиск по карте"
        aria-expanded={isOpen}
        aria-controls={isOpen ? panelId : undefined}
        title="Поиск по карте"
        onClick={() => (isOpen ? closePanel() : onOpenChange(true))}
      >
        <SearchIcon />
      </button>

      {isOpen && (
        <section
          className={styles.panel}
          id={panelId}
          aria-label="Поиск по карте"
        >
          <header className={styles.header}>
            <h2>Поиск</h2>
            <button
              type="button"
              className={styles.iconButton}
              aria-label="Закрыть поиск"
              onClick={closePanel}
            >
              <CloseIcon />
            </button>
          </header>

          <div className={styles.field}>
            <SearchIcon />
            <input
              ref={input}
              type="text"
              role="searchbox"
              inputMode="search"
              aria-label="Город, регион или группа"
              placeholder="Город, регион или группа"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(event) => changeQuery(event.target.value)}
            />
            {query && (
              <button
                type="button"
                className={styles.iconButton}
                aria-label="Очистить запрос"
                onClick={() => {
                  changeQuery('')
                  input.current?.focus()
                }}
              >
                <CloseIcon />
              </button>
            )}
          </div>

          <div
            className={styles.categories}
            role="group"
            aria-label="Категория результатов"
          >
            {categories.map(({ kind, title }) => (
              <button
                type="button"
                key={kind}
                aria-pressed={kind === category}
                onClick={() => {
                  setCategory(kind)
                  setLimit(PAGE_SIZE)
                  if (resultsViewport.current) {
                    resultsViewport.current.scrollTop = 0
                  }
                }}
              >
                {title}
              </button>
            ))}
          </div>

          <div className={styles.results} ref={resultsViewport}>
            {hasError ? (
              <div className={styles.status} role="status">
                <p>Не удалось загрузить данные поиска.</p>
                <button type="button" className={styles.more} onClick={onRetry}>
                  Повторить
                </button>
              </div>
            ) : !index ? (
              <p className={styles.status} role="status">
                Загружаем данные поиска…
              </p>
            ) : normalizedQuery && !sections.length ? (
              <p className={styles.status} role="status">
                Ничего не найдено.
              </p>
            ) : normalizedQuery ? (
              <>
                <span className="visually-hidden" role="status">
                  {resultCount > 0 ? `Найдено: ${resultCount}` : ''}
                </span>
                {sections.map(({ kind, title, results }) => (
                  <section key={kind} className={styles.resultGroup}>
                    <h3>
                      {title} <span>· {results.length}</span>
                    </h3>
                    <ul className={styles.resultList}>
                      {results.slice(0, limit).map((result) => (
                        <li key={result.id}>
                          <button
                            type="button"
                            className={styles.result}
                            onClick={() => onSelect(result)}
                          >
                            <span className={styles.resultText}>
                              <strong>{result.name}</strong>
                              {result.context && (
                                <small>{result.context}</small>
                              )}
                            </span>
                            <svg
                              viewBox="0 0 24 24"
                              fill="none"
                              aria-hidden="true"
                            >
                              <path d="m9 6 6 6-6 6" />
                            </svg>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
                {sections.some(({ results }) => results.length > limit) && (
                  <button
                    type="button"
                    className={styles.more}
                    onClick={() => setLimit((current) => current + PAGE_SIZE)}
                  >
                    Показать ещё
                  </button>
                )}
              </>
            ) : null}
          </div>
        </section>
      )}
    </div>
  )
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m15.25 15.25 4.25 4.25" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  )
}
