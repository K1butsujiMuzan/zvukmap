'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

import { ThemeSwitch } from '@/components/ui/ThemeSwitch/ThemeSwitch'
import { getMusicCatalog } from '@/services/music-catalog/get-music-catalog'
import type { MapPlace } from '@/shared/types/map-place'
import type {
  Artist,
  ArtistFilters,
  MusicCatalog,
} from '@/shared/types/music-catalog'
import { analyticsUrl } from '@/utils/analytics-url'
import { artistCatalogUrl } from '@/utils/artist-catalog-url'
import { filterArtists } from '@/utils/filter-artists'

import { countArtistsByCity } from './data/catalog-geography'
import type { CatalogCity } from './data/catalog-geography'
import { loadDetails, loadMap } from './data/load-map'
import { GenreResults } from './GenreResults/GenreResults'
import { LinkedMapCity } from './LinkedMapCity'
import { DEFAULT_MAP_LAYER, getMapLayerCounts } from './map-layer-settings'
import type { MapLayerSettings } from './map-layer-settings'
import { MapBottomPanels } from './MapBottomPanels/MapBottomPanels'
import { MapControls } from './MapControls/MapControls'
import { MapLayers } from './MapLayers'
import { MapSearch } from './MapSearch/MapSearch'
import type { MapSearchResult } from './MapSearch/search-map'
import type { MapTool } from './MapSidebar/MapSidebar'
import { PlaceResults } from './PlaceResults'
import { fitWorld, projectDetails, projectWorld } from './project-map'
import type { MapBounds, World, WorldDetails } from './project-map'
import { useMapNavigation } from './use-map-navigation'

import styles from './MusicMap.module.scss'

const ZOOM_STEP = 1.45
const EMPTY_ARTISTS: readonly Artist[] = []

type Selection =
  | { kind: 'place'; place: MapPlace; artist?: Artist; returnRegion?: MapPlace }
  | { kind: 'genre' }

export function MusicMap() {
  const [world, setWorld] = useState<World>()
  const [details, setDetails] = useState<WorldDetails>()
  const [linkedCity, setLinkedCity] = useState<string | null>(null)
  const [catalog, setCatalog] = useState<MusicCatalog>()
  const [filters, setFilters] = useState<ArtistFilters>({})
  const [layer, setLayer] = useState(DEFAULT_MAP_LAYER)
  const [selected, setSelected] = useState<Selection>()
  const [isMapOnly, setIsMapOnly] = useState(false)
  const [activeTool, setActiveTool] = useState<MapTool>()
  const [mapError, setMapError] = useState(false)
  const [detailError, setDetailError] = useState(false)
  const [catalogError, setCatalogError] = useState(false)
  const [loadAttempt, setLoadAttempt] = useState(0)
  const viewport = useRef<SVGSVGElement>(null)
  const navigation = useMapNavigation(viewport)
  const { size, view } = navigation
  const needsDetails = Boolean(size.width && view.k / fitWorld(size) >= 1.6)
  const filterCount = Object.values(filters).filter(Boolean).length
  const hasFilters = filterCount > 0
  const activeGenre = catalog?.genres.find(
    (genre) => genre.id === filters.genreId
  )
  const shouldLoadDetails =
    needsDetails ||
    hasFilters ||
    layer.level === 'region' ||
    Boolean(linkedCity || (activeTool && activeTool !== 'layers' && !isMapOnly))
  const hasMapDataError =
    mapError ||
    (detailError &&
      (needsDetails ||
        hasFilters ||
        Boolean(linkedCity) ||
        layer.level === 'region'))
  const isRegionLayerLoading =
    layer.level === 'region' && !details && !hasMapDataError
  const visibleSelection =
    !isMapOnly && selected?.kind === 'place' ? selected : undefined
  const backRegion = visibleSelection?.returnRegion
  const visibleGenre =
    !isMapOnly && selected?.kind === 'genre' ? activeGenre : undefined
  const catalogArtists = catalog?.artists ?? EMPTY_ARTISTS
  const filteredArtists = useMemo(
    () => filterArtists(catalogArtists, filters),
    [catalogArtists, filters]
  )
  const artistsWithoutGenreFilter = useMemo(
    () =>
      filters.genreId
        ? filterArtists(catalogArtists, { ...filters, genreId: undefined })
        : filteredArtists,
    [catalogArtists, filteredArtists, filters]
  )
  const catalogCities = useMemo(
    () => countArtistsByCity(filteredArtists),
    [filteredArtists]
  )
  const layerCounts = useMemo(
    () => (catalog ? getMapLayerCounts(filteredArtists, layer) : undefined),
    [catalog, filteredArtists, layer]
  )

  useEffect(() => {
    if (world) {
      return
    }

    let active = true
    loadMap()
      .then((data) => {
        if (active) {
          setWorld(projectWorld(data))
        }
      })
      .catch(() => {
        if (active) {
          setMapError(true)
        }
      })

    return () => {
      active = false
    }
  }, [loadAttempt, world])

  useEffect(() => {
    if (!shouldLoadDetails || details) {
      return
    }

    let active = true
    loadDetails()
      .then((data) => {
        if (active) {
          setDetails(projectDetails(data))
          setDetailError(false)
        }
      })
      .catch(() => {
        if (active) {
          setDetailError(true)
        }
      })

    return () => {
      active = false
    }
  }, [shouldLoadDetails, details, loadAttempt])

  useEffect(() => {
    if (catalog) {
      return
    }

    let active = true
    getMusicCatalog()
      .then((data) => {
        if (active) {
          setCatalog(data)
        }
      })
      .catch(() => {
        if (active) {
          setCatalogError(true)
        }
      })

    return () => {
      active = false
    }
  }, [catalog, loadAttempt])

  function showLayerLevel(level: MapLayerSettings['level']) {
    setLayer((current) =>
      current.level === level ? current : { ...current, level }
    )
  }

  function selectPlace(place: MapPlace, bounds?: MapBounds) {
    if (place.kind !== 'country') showLayerLevel(place.kind)
    setSelected({ kind: 'place', place })
    if (bounds) {
      navigation.focusBounds(bounds)
    }
  }

  function selectSearchResult(result: MapSearchResult) {
    if (result.kind === 'region') {
      selectPlace(result.place, result.bounds)
    } else {
      showLayerLevel('city')
      setSelected({
        kind: 'place',
        place: result.place,
        artist: result.kind === 'artist' ? result.artist : undefined,
      })
      navigation.focusPoint(result.position)
    }

    if (window.matchMedia('(width <= 1140px)').matches) {
      setActiveTool(undefined)
      viewport.current?.focus()
    }
  }

  function retryMapData() {
    setMapError(false)
    setDetailError(false)
    setCatalogError(false)
    setLoadAttempt((attempt) => attempt + 1)
  }

  function clearGenre() {
    setFilters((current) => ({ ...current, genreId: undefined }))
    if (selected?.kind === 'genre') {
      setSelected(undefined)
    }
  }

  function clearFilters() {
    setFilters({})
    if (selected?.kind === 'genre') {
      setSelected(undefined)
    }
  }

  function applyFilters(next: ArtistFilters) {
    setFilters(next)
    if (next.genreId) {
      setSelected({ kind: 'genre' })
    } else if (selected?.kind === 'genre') {
      setSelected(undefined)
    } else if (
      selected?.artist &&
      !filterArtists([selected.artist], next).length
    ) {
      setSelected({ ...selected, artist: undefined })
    }

    setActiveTool(undefined)
    viewport.current?.focus()
  }

  function selectCatalogCity(
    city: CatalogCity,
    artist?: Artist,
    returnRegion?: MapPlace
  ) {
    showLayerLevel('city')
    const projectedCity = (details?.cities ?? world?.cities)?.find(
      ({ place }) => place.id === city.place.id
    )
    setSelected({
      kind: 'place',
      place: projectedCity?.place ?? city.place,
      artist,
      returnRegion,
    })
    if (projectedCity) {
      navigation.focusPoint(projectedCity.position)
    }
    viewport.current?.focus()
  }

  function openRegionalArtist(artist: Artist, region: MapPlace) {
    const city = catalogCities.get(artist.origin.cityId)
    if (city) {
      selectCatalogCity(city, artist, region)
    }
  }

  function returnToRegion(region: MapPlace) {
    const projectedRegion = details?.regions.find(
      ({ place }) => place.id === region.id
    )
    selectPlace(region, projectedRegion?.focusBounds)
    viewport.current?.focus()
  }

  function closeResults() {
    setSelected(undefined)
    viewport.current?.focus()
  }

  function handleEscape(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== 'Escape') {
      return
    }

    if (isMapOnly) {
      setIsMapOnly(false)
    } else if (activeTool) {
      setActiveTool(undefined)
    } else if (selected) {
      closeResults()
    }
  }

  function handleMapKey(event: KeyboardEvent<SVGSVGElement>) {
    const panStep = 48
    switch (event.key) {
      case 'ArrowLeft':
        navigation.panBy(panStep, 0)
        break
      case 'ArrowRight':
        navigation.panBy(-panStep, 0)
        break
      case 'ArrowUp':
        navigation.panBy(0, panStep)
        break
      case 'ArrowDown':
        navigation.panBy(0, -panStep)
        break
      case '+':
      case '=':
        navigation.zoomBy(ZOOM_STEP)
        break
      case '-':
        navigation.zoomBy(1 / ZOOM_STEP)
        break
      case 'Home':
        navigation.resetView()
        break
      default:
        return
    }
    event.preventDefault()
  }

  return (
    <main
      className={styles.map}
      data-show-results={Boolean(visibleSelection || visibleGenre)}
      onKeyDown={handleEscape}
    >
      <Suspense fallback={null}>
        <LinkedMapCity
          details={details}
          ready={Boolean(world && size.width && size.height)}
          onRequest={setLinkedCity}
          onSelect={({ place, position }) => {
            selectPlace(place)
            navigation.focusPoint(position)
          }}
        />
      </Suspense>
      <div className={styles.stage} data-map-only={isMapOnly}>
        <MapSearch
          world={world}
          details={details}
          artists={filteredArtists}
          catalog={catalog}
          filters={filters}
          layer={layer}
          activeGenre={activeGenre}
          activeTool={activeTool}
          isHidden={isMapOnly}
          hasError={mapError || detailError}
          catalogError={catalogError}
          onToolChange={setActiveTool}
          onLayerChange={setLayer}
          onApplyFilters={applyFilters}
          onClearFilters={clearFilters}
          onSelect={selectSearchResult}
          onRetry={retryMapData}
        />
        {!isMapOnly && (
          <div className={styles.themeControl}>
            <ThemeSwitch />
          </div>
        )}
        <MapControls
          canZoomIn={navigation.canZoomIn}
          canZoomOut={navigation.canZoomOut}
          isMapOnly={isMapOnly}
          onZoomIn={() => navigation.zoomBy(ZOOM_STEP)}
          onZoomOut={() => navigation.zoomBy(1 / ZOOM_STEP)}
          onResetView={() => navigation.resetView()}
          onToggleMapOnly={() => setIsMapOnly((current) => !current)}
        />
        <MapBottomPanels
          isHidden={isMapOnly}
          genreName={activeGenre?.name}
          otherFilterCount={filterCount - Number(Boolean(activeGenre))}
          isLayerEmpty={layerCounts?.maximum === 0}
          layer={layer}
          isGenreOverviewOpen={Boolean(visibleGenre)}
          onToggleGenreOverview={() =>
            setSelected(visibleGenre ? undefined : { kind: 'genre' })
          }
        />
        <svg
          ref={viewport}
          className={styles.viewport}
          viewBox={
            size.width && size.height
              ? `0 0 ${size.width} ${size.height}`
              : undefined
          }
          aria-label="Музыкальная карта мира"
          role="group"
          tabIndex={0}
          onKeyDown={handleMapKey}
          onClick={(event) => {
            if (!isMapOnly && event.target === event.currentTarget) {
              setSelected(undefined)
            }
          }}
          onDoubleClick={(event) => {
            if (event.target === event.currentTarget) {
              navigation.resetView()
            }
          }}
        >
          {world && size.width > 0 && (
            <MapLayers
              world={world}
              details={details}
              size={size}
              view={view}
              layer={layer}
              layerCounts={layerCounts}
              hasFilters={hasFilters}
              selected={visibleSelection?.place}
              onSelect={isMapOnly ? undefined : selectPlace}
            />
          )}
        </svg>
        {(hasMapDataError || isRegionLayerLoading) && (
          <div className={styles.status} role="status">
            {isRegionLayerLoading ? (
              'Загружаем регионы…'
            ) : (
              <>
                {mapError
                  ? 'Не удалось загрузить карту.'
                  : 'Не удалось загрузить регионы и города.'}{' '}
                <button type="button" onClick={retryMapData}>
                  Повторить
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {visibleGenre && (
        <GenreResults
          key={visibleGenre.id}
          genre={visibleGenre}
          artists={filteredArtists}
          cities={catalogCities}
          catalogUrl={artistCatalogUrl(filters)}
          analyticsHref={analyticsUrl({ ...filters, tab: 'genres' })}
          onSelectCity={selectCatalogCity}
          onClear={() => {
            clearGenre()
            viewport.current?.focus()
          }}
          onClose={closeResults}
        />
      )}
      {visibleSelection && (
        <PlaceResults
          place={visibleSelection.place}
          artist={visibleSelection.artist}
          artistsWithoutGenreFilter={artistsWithoutGenreFilter}
          filteredArtists={filteredArtists}
          activeGenre={activeGenre}
          filters={filters}
          isCatalogLoading={!catalog}
          catalogError={catalogError}
          onRetry={retryMapData}
          onShowPlace={() => {
            selectPlace(visibleSelection.place)
            viewport.current?.focus()
          }}
          onClose={closeResults}
          regionActions={
            visibleSelection.place.kind === 'region'
              ? {
                  onSelectGenre: (genre) =>
                    setFilters((current) => ({
                      ...current,
                      genreId:
                        current.genreId === genre.id ? undefined : genre.id,
                    })),
                  onClearGenre: clearGenre,
                  onSelectCity: selectCatalogCity,
                  onSelectArtist: (artist) =>
                    openRegionalArtist(artist, visibleSelection.place),
                }
              : undefined
          }
          onBackToRegion={
            backRegion ? () => returnToRegion(backRegion) : undefined
          }
        />
      )}
      <span className={styles.announcement} aria-live="polite">
        {visibleGenre
          ? `Открыта география жанра «${visibleGenre.name}»`
          : visibleSelection &&
            (visibleSelection.artist
              ? `Выбран исполнитель: ${visibleSelection.artist.name}`
              : `Выбрано место: ${visibleSelection.place.name}`)}
        {hasFilters &&
          `Исполнителей по выбранным фильтрам — ${filteredArtists.length}.`}
      </span>
    </main>
  )
}
