import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { SkeletonRows, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import type { KeyboardEvent, RefObject } from 'react'

import { LiveCatalogFilters } from '@/components/ui/CatalogFilter/CatalogFilter'
import { Select } from '@/components/ui/Select/Select'
import { useCatalogResource } from '@/hooks/useCatalogResource'
import { getCatalogOptions } from '@/services/music-catalog/live-catalog-client'
import type { ArtistFilters, MusicGenre } from '@/shared/types/music-catalog'
import { artistCatalogQuery } from '@/utils/artist-catalog-url'
import { normalizeSearch } from '@/utils/normalize-search'

import { DEFAULT_MAP_LAYER } from '../map-layer-settings'
import type { MapLayerSettings } from '../map-layer-settings'
import { MapIcon } from '../MapIcon'
import { MapLayerOptions } from '../MapLayerOptions/MapLayerOptions'
import { MapSidebar } from '../MapSidebar/MapSidebar'
import type { MapTool } from '../MapSidebar/MapSidebar'
import type { World, WorldDetails } from '../project-map'
import { useMapLayer } from '../use-map-layer'
import {
  categories,
  makeSearchIndex,
  searchMap,
  searchSortOptions,
} from './search-map'
import type { MapSearchResult, SearchCategory, SearchSort } from './search-map'
import {
  ArtistSearchResults,
  ArtistSearchSkeleton,
  SearchResultGroup,
} from './SearchResults'

import styles from './MapSearch.module.scss'

const PAGE_SIZE = 8

const toolLabels = {
  search: { panel: 'Поиск по карте', close: 'Закрыть поиск' },
  filters: { panel: 'Фильтры карты', close: 'Закрыть фильтры' },
  layers: { panel: 'Слои карты', close: 'Закрыть слои' },
}

type Props = {
  world?: World
  details?: WorldDetails
  filters: ArtistFilters
  layer: MapLayerSettings
  activeTool?: MapTool
  input: RefObject<HTMLInputElement | null>
  isHidden: boolean
  hasError: boolean
  onToolChange: (tool?: MapTool) => void
  onLayerChange: (layer: MapLayerSettings) => void
  onApplyFilters: (filters: ArtistFilters, genre?: MusicGenre) => void
  onClearFilters: () => void
  onSelect: (result: MapSearchResult) => void
  onRetry: () => void
}

export function MapSearch({
  world,
  details,
  filters,
  layer,
  activeTool,
  input,
  isHidden,
  hasError,
  onToolChange,
  onLayerChange,
  onApplyFilters,
  onClearFilters,
  onSelect,
  onRetry,
}: Props) {
  const [query, setQuery] = useState('')
  const [artistQuery, setArtistQuery] = useState('')
  const [category, setCategory] = useState<SearchCategory>('all')
  const [sort, setSort] = useState<SearchSort>('relevance')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const searchTrigger = useRef<HTMLButtonElement>(null)
  const filterTrigger = useRef<HTMLButtonElement>(null)
  const layerTrigger = useRef<HTMLButtonElement>(null)
  const resultsViewport = useRef<HTMLDivElement>(null)
  const panelId = useId()
  const searchIsVisible = activeTool === 'search' && !isHidden
  const filterCount = Object.values(filters).filter(Boolean).length
  const hasFilters = filterCount > 0
  const showPlaces = category !== 'artist'
  const showArtists = category === 'all' || category === 'artist'
  const typedQuery = query.trim()
  const matchArtistCounts =
    searchIsVisible && Boolean(typedQuery && (filters.genreId || filters.kind))
  const cityMatches = useMapLayer(
    filters,
    DEFAULT_MAP_LAYER,
    matchArtistCounts && (category === 'all' || category === 'city')
  )
  const regionMatches = useMapLayer(
    filters,
    { ...DEFAULT_MAP_LAYER, level: 'region' },
    matchArtistCounts && (category === 'all' || category === 'region')
  )
  const options = useCatalogResource(
    activeTool === 'filters' && !isHidden ? getCatalogOptions : undefined
  )

  useEffect(() => {
    if (searchIsVisible) {
      input.current?.focus()
    }
  }, [input, searchIsVisible])

  useEffect(() => {
    if (!searchIsVisible || !showArtists) return
    const timer = setTimeout(() => setArtistQuery(typedQuery), 250)
    return () => clearTimeout(timer)
  }, [searchIsVisible, showArtists, typedQuery])

  const isMatchingPlaces = cityMatches.isLoading || regionMatches.isLoading
  const placeMatchesFailed = cityMatches.hasError || regionMatches.hasError
  const matchingCities = cityMatches.counts?.counts
  const matchingRegions = regionMatches.counts?.counts
  const index = useMemo(
    () =>
      world && details && searchIsVisible && showPlaces
        ? makeSearchIndex(
            world,
            details,
            filters,
            matchingCities,
            matchingRegions
          )
        : undefined,
    [
      world,
      details,
      filters,
      matchingCities,
      matchingRegions,
      searchIsVisible,
      showPlaces,
    ]
  )
  const normalizedQuery = normalizeSearch(query)
  const sections = useMemo(
    () => (index ? searchMap(index, normalizedQuery, category, sort) : []),
    [category, index, normalizedQuery, sort]
  )

  function closePanel() {
    onToolChange(undefined)
    const triggers = {
      search: searchTrigger,
      filters: filterTrigger,
      layers: layerTrigger,
    }
    if (activeTool) triggers[activeTool].current?.focus()
  }

  function handleEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && activeTool) {
      event.stopPropagation()
      closePanel()
    }
  }

  function resetResultPage() {
    setLimit(PAGE_SIZE)
    if (resultsViewport.current) {
      resultsViewport.current.scrollTop = 0
    }
  }

  function changeQuery(value: string) {
    setQuery(value)
    resetResultPage()
  }

  if (isHidden) {
    return null
  }

  const artistRequest = artistCatalogQuery(filters)
  artistRequest.set('q', artistQuery)
  const request = artistRequest.toString()

  return (
    <div className={styles.search} onKeyDown={handleEscape}>
      <MapSidebar
        activeTool={activeTool}
        filterCount={filterCount}
        panelId={panelId}
        searchTrigger={searchTrigger}
        filterTrigger={filterTrigger}
        layerTrigger={layerTrigger}
        onToggleTool={(tool) =>
          activeTool === tool ? closePanel() : onToolChange(tool)
        }
      />

      {activeTool && (
        <section
          className={styles.panel}
          id={panelId}
          data-tool={activeTool}
          aria-label={toolLabels[activeTool].panel}
        >
          <header className={styles.header}>
            <h2>
              {activeTool === 'layers' ? 'Слои карты' : 'Поиск и фильтры'}
            </h2>
            <button
              type="button"
              className={styles.iconButton}
              aria-label={toolLabels[activeTool].close}
              onClick={closePanel}
            >
              <CloseIcon />
            </button>
          </header>

          {activeTool !== 'layers' && (
            <div
              className={styles.toolTabs}
              role="group"
              aria-label="Инструмент карты"
            >
              <button
                type="button"
                aria-pressed={activeTool === 'search'}
                onClick={() => onToolChange('search')}
              >
                Поиск
              </button>
              <button
                type="button"
                aria-pressed={activeTool === 'filters'}
                onClick={() => onToolChange('filters')}
              >
                Фильтры
                {hasFilters && (
                  <span className={styles.filterCount}>{filterCount}</span>
                )}
              </button>
            </div>
          )}

          {activeTool === 'layers' ? (
            <MapLayerOptions layer={layer} onChange={onLayerChange} />
          ) : activeTool === 'filters' ? (
            options.result.status === 'ready' ? (
              <LiveCatalogFilters
                key={artistCatalogQuery(filters).toString()}
                options={options.result.data}
                filters={filters}
                showCount
                onApply={(next) => {
                  resetResultPage()
                  const genres =
                    options.result.status === 'ready'
                      ? options.result.data.genres
                      : []
                  onApplyFilters(
                    next,
                    genres.find(({ id }) => id === next.genreId)
                  )
                }}
                onClear={() => {
                  resetResultPage()
                  onClearFilters()
                }}
              />
            ) : options.result.status === 'error' ? (
              <div className={styles.status} role="status">
                <p>Не удалось загрузить фильтры каталога.</p>
                <button
                  type="button"
                  className={styles.more}
                  onClick={options.retry}
                >
                  Повторить
                </button>
              </div>
            ) : (
              <SkeletonStatus
                className={styles.status}
                label="Загружаем фильтры каталога…"
              >
                <SkeletonRows count={5} />
              </SkeletonStatus>
            )
          ) : (
            <>
              <div className={styles.field}>
                <MapIcon name="search" />
                <input
                  ref={input}
                  type="text"
                  role="searchbox"
                  inputMode="search"
                  aria-label="Город, регион или исполнитель"
                  placeholder="Город, регион, исполнитель"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={128}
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

              <div className={styles.searchOptions}>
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
                        resetResultPage()
                      }}
                    >
                      {title}
                    </button>
                  ))}
                </div>
                {!hasError &&
                  !placeMatchesFailed &&
                  !isMatchingPlaces &&
                  sections.length > 0 && (
                    <Select
                      className={styles.sort}
                      label="Сортировка городов и регионов"
                      options={searchSortOptions}
                      value={sort}
                      onChange={(value) => {
                        setSort(value)
                        resetResultPage()
                      }}
                    />
                  )}
              </div>

              <div className={styles.results} ref={resultsViewport}>
                {showPlaces &&
                  (hasError || placeMatchesFailed ? (
                    <div className={styles.status} role="status">
                      <p>Не удалось загрузить данные поиска.</p>
                      <button
                        type="button"
                        className={styles.more}
                        onClick={() => {
                          if (hasError) onRetry()
                          if (cityMatches.hasError) cityMatches.retry()
                          if (regionMatches.hasError) regionMatches.retry()
                        }}
                      >
                        Повторить
                      </button>
                    </div>
                  ) : !index || isMatchingPlaces ? (
                    <SkeletonStatus label="Загружаем данные поиска…">
                      <SkeletonRows count={5} height={46} />
                    </SkeletonStatus>
                  ) : normalizedQuery && !sections.length && !showArtists ? (
                    <p className={styles.status} role="status">
                      Ничего не найдено.
                    </p>
                  ) : (
                    <>
                      {sections.map(({ kind, title, results }) => (
                        <SearchResultGroup
                          key={kind}
                          title={title}
                          results={results}
                          limit={limit}
                          onSelect={onSelect}
                        />
                      ))}
                      {sections.some(
                        ({ results }) => results.length > limit
                      ) && (
                        <button
                          type="button"
                          className={styles.more}
                          onClick={() =>
                            setLimit((current) => current + PAGE_SIZE)
                          }
                        >
                          Показать ещё
                        </button>
                      )}
                    </>
                  ))}
                {showArtists &&
                  typedQuery &&
                  (typedQuery === artistQuery ? (
                    <ArtistSearchResults
                      key={request}
                      request={request}
                      showEmpty={
                        !showPlaces || Boolean(index && !sections.length)
                      }
                      onSelect={onSelect}
                    />
                  ) : (
                    <ArtistSearchSkeleton />
                  ))}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  )
}

function CloseIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  )
}
