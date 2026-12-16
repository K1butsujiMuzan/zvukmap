'use client'

import { useSearchParams } from 'next/navigation'
import {
  Suspense,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react'

import { Select } from '@/components/ui/Select/Select'
import { Skeleton, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { useCatalogPages } from '@/hooks/useCatalogPages'
import {
  getCatalogArtists,
  getCatalogOptions,
} from '@/services/music-catalog/live-catalog-client'
import {
  ARTIST_AVAILABILITY_FILTERS,
  ARTIST_KIND_OPTIONS,
} from '@/shared/constants/artist-filters'
import { catalogGenreId } from '@/shared/constants/catalog-ids'
import type { CatalogFilterOptions } from '@/shared/types/live-catalog'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import {
  artistCatalogQuery,
  artistCatalogUrl,
  artistProfileUrl,
  readArtistFilters,
} from '@/utils/artist-catalog-url'

import { ArtistCard } from './ArtistCard'
import { ArtistCardsSkeleton } from './ArtistCardsSkeleton'
import { LiveCatalogFilters } from './LiveCatalogFilters'

import styles from './Artists.module.scss'

const emptyOptions: CatalogFilterOptions = {
  genres: [],
  countries: [],
  regions: [],
}

export function Artists() {
  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <h1 className={styles.title}>Исполнители</h1>
        <p>Находите музыку по стране, региону, городу и жанру.</p>
      </header>
      <Suspense
        fallback={
          <>
            <SkeletonStatus
              className={styles.toolbar}
              label="Загружаем фильтры каталога…"
            >
              <Skeleton className={styles.search} height={42} />
              {Array.from({ length: 5 }, (_, index) => (
                <Skeleton height={42} key={index} />
              ))}
            </SkeletonStatus>
            <ArtistCardsSkeleton />
          </>
        }
      >
        <ArtistCatalog />
      </Suspense>
    </main>
  )
}

function ArtistCatalog() {
  const params = useSearchParams()
  const urlFilters = readArtistFilters(params)
  const filters = {
    genreId: catalogGenreId(urlFilters.genreId),
    countryCode: urlFilters.countryCode,
    regionId: urlFilters.regionId,
    cityId: urlFilters.cityId,
    kind: urlFilters.kind,
  }
  const hasAvailabilityFilters = ARTIST_AVAILABILITY_FILTERS.some(
    ({ key }) => urlFilters[key]
  )
  const [options, setOptions] = useState<CatalogFilterOptions>()
  const [optionsError, setOptionsError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [search, setSearch] = useState(query.trim())
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const filterId = useId()
  const filterButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 250)
    return () => clearTimeout(timer)
  }, [query])

  useEffect(() => {
    const controller = new AbortController()
    getCatalogOptions(controller.signal)
      .then(setOptions)
      .catch(() => {
        if (!controller.signal.aborted) setOptionsError(true)
      })
    return () => controller.abort()
  }, [attempt])

  const url = artistCatalogUrl(filters)
  const request = artistCatalogQuery(filters)
  if (search) request.set('q', search)
  const searchKey = request.toString()
  const filterCount = Object.values(filters).filter(Boolean).length
  const directories = options ?? emptyOptions
  const regions = filters.countryCode
    ? directories.regions.filter(
        ({ countryCode }) => countryCode === filters.countryCode
      )
    : directories.regions

  function applyFilters(next: ArtistFilters) {
    const nextUrl = artistCatalogUrl(next)
    if (nextUrl !== `${window.location.pathname}${window.location.search}`) {
      window.history.pushState(null, '', nextUrl)
    }
  }

  function closeFilters() {
    setIsFilterOpen(false)
    filterButton.current?.focus()
  }

  return (
    <>
      <div className={styles.toolbar}>
        <label className={styles.search}>
          <span className="visually-hidden">Поиск исполнителей</span>
          <input
            type="search"
            placeholder="Найти исполнителя"
            value={query}
            maxLength={128}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <QuickFilter
          title="Музыкальный жанр"
          loading={!options && !optionsError}
          all="Все жанры"
          options={directories.genres}
          value={filters.genreId}
          onChange={(genreId) => applyFilters({ ...filters, genreId })}
        />
        <QuickFilter
          title="Страна"
          loading={!options && !optionsError}
          all="Все страны"
          options={directories.countries}
          value={filters.countryCode}
          onChange={(countryCode) =>
            applyFilters({
              ...filters,
              countryCode,
              regionId: undefined,
              cityId: undefined,
            })
          }
        />
        <QuickFilter
          title="Регион"
          loading={!options && !optionsError}
          all="Все регионы"
          options={regions}
          value={filters.regionId}
          onChange={(regionId) =>
            applyFilters({
              ...filters,
              regionId,
              cityId: regionId ? undefined : filters.cityId,
            })
          }
        />
        <QuickFilter
          title="Тип исполнителя"
          all="Все исполнители"
          options={ARTIST_KIND_OPTIONS}
          value={filters.kind}
          onChange={(kind) => applyFilters({ ...filters, kind })}
        />
        <button
          ref={filterButton}
          type="button"
          className={styles.control}
          aria-expanded={isFilterOpen}
          aria-controls={isFilterOpen ? filterId : undefined}
          onClick={() => setIsFilterOpen((current) => !current)}
        >
          Фильтры{filterCount > 0 && ` (${filterCount})`}
        </button>
      </div>

      {optionsError && (
        <div className={styles.status} role="status">
          <p>Не удалось загрузить список жанров и территорий.</p>
          <button
            type="button"
            className={styles.control}
            onClick={() => {
              setOptionsError(false)
              setAttempt((current) => current + 1)
            }}
          >
            Повторить
          </button>
        </div>
      )}
      {hasAvailabilityFilters && (
        <p className={styles.note}>
          Фильтры по наличию композиций, ссылок и контактов пока недоступны.
        </p>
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
            <LiveCatalogFilters
              key={url}
              filters={filters}
              options={directories}
              loading={!options && !optionsError}
              onApply={(next) => {
                applyFilters(next)
                closeFilters()
              }}
              onClear={() => applyFilters({})}
            />
          </aside>
        )}
        <CatalogResults
          key={searchKey}
          query={searchKey}
          filters={filters}
          options={directories}
          onFiltersChange={applyFilters}
        />
      </div>
    </>
  )
}

function CatalogResults({
  query,
  filters,
  options,
  onFiltersChange,
}: {
  query: string
  filters: ArtistFilters
  options: CatalogFilterOptions
  onFiltersChange: (filters: ArtistFilters) => void
}) {
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      getCatalogArtists(query, cursor, signal),
    [query]
  )
  const { page, loading, hasError, loadMore } = useCatalogPages(load)
  const results = page?.items ?? []
  const city = results.find(({ origin }) => origin?.cityId === filters.cityId)
    ?.origin?.cityName
  const region = options.regions.find(({ id }) => id === filters.regionId)?.name
  const chips = [
    {
      key: 'genreId',
      label:
        filters.genreId &&
        (options.genres.find(({ id }) => id === filters.genreId)?.name ??
          'Жанр'),
    },
    {
      key: 'countryCode',
      label:
        filters.countryCode &&
        (options.countries.find(({ id }) => id === filters.countryCode)?.name ??
          filters.countryCode),
    },
    {
      key: 'regionId',
      label: filters.regionId && (region ? `Регион · ${region}` : 'Регион'),
    },
    {
      key: 'cityId',
      label: filters.cityId && (city ? `Город · ${city}` : 'Город'),
    },
    {
      key: 'kind',
      label: ARTIST_KIND_OPTIONS.find(({ id }) => id === filters.kind)?.name,
    },
  ].filter(({ label }) => Boolean(label))

  return (
    <section className={styles.results} aria-label="Результаты каталога">
      {chips.length > 0 && (
        <ul className={styles.chips} aria-label="Применённые фильтры">
          {chips.map(({ key, label }) => (
            <li key={key}>
              <button
                type="button"
                aria-label={`Убрать фильтр «${label}»`}
                onClick={() =>
                  onFiltersChange({ ...filters, [key]: undefined })
                }
              >
                {label} <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              className={styles.clear}
              onClick={() => onFiltersChange({})}
            >
              Сбросить все
            </button>
          </li>
        </ul>
      )}
      {page && (
        <>
          <div className={styles.summary}>
            <p className={styles.count} role="status">
              Показано исполнителей — {results.length}
            </p>
          </div>
          {results.length > 0 ? (
            <ul className={styles.grid}>
              {results.map((artist) => (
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
        </>
      )}
      {hasError && (
        <div className={styles.status} role="status">
          <p>
            {page
              ? 'Не удалось загрузить следующую страницу.'
              : 'Не удалось загрузить каталог исполнителей.'}
          </p>
          <button type="button" className={styles.control} onClick={loadMore}>
            Повторить
          </button>
        </div>
      )}
      {loading && (
        <ArtistCardsSkeleton
          label={page ? 'Подгружаем исполнителей…' : undefined}
        />
      )}
      {page?.nextCursor && !hasError && (
        <button
          type="button"
          className={`${styles.control} ${styles.more}`}
          disabled={loading}
          onClick={loadMore}
        >
          Показать ещё
        </button>
      )}
    </section>
  )
}

function QuickFilter<Id extends string>({
  title,
  all,
  options,
  value,
  loading,
  onChange,
}: {
  title: string
  all: string
  options: readonly { id: Id; name: string }[]
  value?: Id
  loading?: boolean
  onChange: (value?: Id) => void
}) {
  const missingValue =
    value !== undefined && !options.some(({ id }) => id === value)
  return (
    <Select
      label={title}
      value={value}
      disabled={!options.length}
      loading={loading}
      options={[
        { id: undefined, name: all },
        ...(missingValue ? [{ id: value, name: title }] : []),
        ...options,
      ]}
      onChange={onChange}
    />
  )
}
