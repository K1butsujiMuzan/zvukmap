'use client'

import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useId, useMemo, useRef, useState } from 'react'

import { CatalogFilter } from '@/components/ui/CatalogFilter/CatalogFilter'
import { getMusicCatalog } from '@/services/music-catalog/get-music-catalog'
import { ARTIST_KIND_OPTIONS } from '@/shared/constants/artist-filters'
import type {
  Artist,
  ArtistFilters,
  MusicCatalog,
} from '@/shared/types/music-catalog'
import {
  artistCatalogUrl,
  artistProfileUrl,
  readArtistFilters,
} from '@/utils/artist-catalog-url'
import { filterArtists } from '@/utils/filter-artists'

import { ArtistCard } from './ArtistCard'
import { getActiveArtistFilters, searchArtists } from './catalog-search'

import styles from './Artists.module.scss'

const PAGE_SIZE = 8
const EMPTY_ARTISTS: readonly Artist[] = []
const nameOrder = new Intl.Collator('ru', { numeric: true })

export function Artists() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Исполнители</h1>
        <p>Находите музыку по городу, региону и жанру.</p>
      </header>
      <Suspense
        fallback={
          <p className={styles.status} role="status">
            Загружаем каталог…
          </p>
        }
      >
        <ArtistCatalog />
      </Suspense>
    </main>
  )
}

function ArtistCatalog() {
  const params = useSearchParams()
  const filters = useMemo(() => readArtistFilters(params), [params])
  const [catalog, setCatalog] = useState<MusicCatalog>()
  const [hasError, setHasError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState('')
  const [direction, setDirection] = useState(1)
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE)
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const filterId = useId()
  const filterButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    let active = true
    getMusicCatalog()
      .then((data) => {
        if (active) setCatalog(data)
      })
      .catch(() => {
        if (active) setHasError(true)
      })

    return () => {
      active = false
    }
  }, [attempt])

  const artists = catalog?.artists ?? EMPTY_ARTISTS
  const searchMatches = useMemo(
    () => searchArtists(artists, query),
    [artists, query]
  )
  const results = useMemo(
    () =>
      [...filterArtists(searchMatches, filters)].sort(
        (a, b) => direction * nameOrder.compare(a.name, b.name)
      ),
    [direction, filters, searchMatches]
  )
  const activeFilters = catalog ? getActiveArtistFilters(catalog, filters) : []
  const regions = new Map(
    artists.map(({ origin }) => [
      origin.regionId,
      origin.regionName || origin.regionId,
    ])
  )

  function applyFilters(next: ArtistFilters) {
    const url = artistCatalogUrl(next)
    if (url !== `${window.location.pathname}${window.location.search}`) {
      window.history.pushState(null, '', url)
    }
    setVisibleCount(PAGE_SIZE)
  }

  function closeFilters() {
    setIsFilterOpen(false)
    filterButton.current?.focus()
  }

  function retry() {
    setHasError(false)
    setAttempt((current) => current + 1)
  }

  return (
    <>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <span className="visually-hidden">Поиск исполнителей</span>
          <input
            type="search"
            placeholder="Найти исполнителя, город или жанр"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setVisibleCount(PAGE_SIZE)
            }}
          />
        </label>
        <QuickFilter
          title="Музыкальный жанр"
          all="Все жанры"
          options={catalog?.genres ?? []}
          value={filters.genreId}
          onChange={(genreId) => applyFilters({ ...filters, genreId })}
        />
        <QuickFilter
          title="Регион"
          all="Все регионы"
          options={[...regions]
            .filter(([id]) => id)
            .map(([id, name]) => ({ id, name }))
            .sort((a, b) => nameOrder.compare(a.name, b.name))}
          value={filters.regionId}
          onChange={(regionId) => {
            const cityMatches =
              !regionId ||
              artists.some(
                ({ origin }) =>
                  origin.regionId === regionId &&
                  origin.cityId === filters.cityId
              )
            applyFilters({
              ...filters,
              regionId,
              cityId: cityMatches ? filters.cityId : undefined,
            })
          }}
        />
        <QuickFilter
          title="Тип исполнителя"
          all="Все исполнители"
          options={ARTIST_KIND_OPTIONS}
          value={filters.kind}
          onChange={(kind) =>
            applyFilters({
              ...filters,
              kind: ARTIST_KIND_OPTIONS.find(({ id }) => id === kind)?.id,
            })
          }
        />
        <button
          ref={filterButton}
          type="button"
          className={styles.control}
          aria-expanded={isFilterOpen}
          aria-controls={isFilterOpen ? filterId : undefined}
          disabled={!catalog}
          onClick={() => setIsFilterOpen((current) => !current)}
        >
          Фильтры{activeFilters.length > 0 && ` (${activeFilters.length})`}
        </button>
      </div>

      {activeFilters.length > 0 && (
        <ul className={styles.chips} aria-label="Применённые фильтры">
          {activeFilters.map(({ key, label }) => (
            <li key={key}>
              <button
                type="button"
                aria-label={`Убрать фильтр «${label}»`}
                onClick={() => applyFilters({ ...filters, [key]: undefined })}
              >
                {label} <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className={styles.clear}
              onClick={() => applyFilters({})}
            >
              Сбросить все
            </button>
          </li>
        </ul>
      )}

      <div className={styles.layout} data-filters-open={isFilterOpen}>
        {isFilterOpen && (
          <aside
            className={styles.filterPanel}
            id={filterId}
            aria-label="Фильтры каталога"
            onKeyDown={(event) => {
              if (event.key === 'Escape') closeFilters()
            }}
          >
            <div className={styles.filterHeader}>
              <h2>Фильтры</h2>
              <button
                type="button"
                className={styles.control}
                aria-label="Закрыть фильтры"
                onClick={closeFilters}
              >
                ×
              </button>
            </div>
            <CatalogFilter
              key={params.toString()}
              catalog={catalog}
              filters={filters}
              searchMatches={searchMatches}
              hasError={hasError}
              onApply={(next) => {
                applyFilters(next)
                closeFilters()
              }}
              onClear={() => applyFilters({})}
              onRetry={retry}
            />
          </aside>
        )}
        <section className={styles.results} aria-label="Результаты каталога">
          {hasError ? (
            <div className={styles.status} role="status">
              <p>Не удалось загрузить каталог исполнителей.</p>
              <button type="button" className={styles.control} onClick={retry}>
                Повторить
              </button>
            </div>
          ) : !catalog ? (
            <p className={styles.status} role="status">
              Загружаем каталог…
            </p>
          ) : (
            <>
              <div className={styles.summary}>
                <p className={styles.count} role="status">
                  Найдено исполнителей — {results.length}
                </p>
                <p className={styles.note}>Демонстрационные данные</p>
                <label className={styles.sort}>
                  <span className="visually-hidden">Сортировка</span>
                  <select
                    value={direction}
                    onChange={(event) => {
                      setDirection(Number(event.target.value))
                      setVisibleCount(PAGE_SIZE)
                    }}
                  >
                    <option value={1}>По названию А–Я</option>
                    <option value={-1}>По названию Я–А</option>
                  </select>
                </label>
              </div>
              {results.length > 0 ? (
                <ul className={styles.grid}>
                  {results.slice(0, visibleCount).map((artist) => (
                    <li key={artist.id}>
                      <ArtistCard
                        artist={artist}
                        href={artistProfileUrl(artist.id, filters)}
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={styles.status}>
                  По запросу и выбранным фильтрам исполнителей нет.
                </p>
              )}
              {results.length > visibleCount && (
                <button
                  type="button"
                  className={`${styles.control} ${styles.more}`}
                  onClick={() =>
                    setVisibleCount((current) => current + PAGE_SIZE)
                  }
                >
                  Показать ещё
                </button>
              )}
            </>
          )}
        </section>
      </div>
    </>
  )
}

function QuickFilter({
  title,
  all,
  options,
  value,
  onChange,
}: {
  title: string
  all: string
  options: readonly { id: string; name: string }[]
  value?: string
  onChange: (value?: string) => void
}) {
  return (
    <select
      aria-label={title}
      value={value ?? ''}
      disabled={!options.length}
      onChange={(event) => onChange(event.target.value || undefined)}
    >
      <option value="">{all}</option>
      {value && !options.some(({ id }) => id === value) && (
        <option value={value}>{value}</option>
      )}
      {options.map(({ id, name }) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </select>
  )
}
