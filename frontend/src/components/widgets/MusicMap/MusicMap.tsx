'use client'

import { useRouter } from 'next/navigation'
import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

import { SiteHeader } from '@/components/layouts/SiteHeader/SiteHeader'
import {
  Skeleton,
  SkeletonMap,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'
import { getMusicCatalog } from '@/services/music-catalog/get-music-catalog'
import { getArtistPreview } from '@/services/music-catalog/live-catalog-client'
import type { CatalogArtist } from '@/shared/types/live-catalog'
import type { MapPlace } from '@/shared/types/map-place'
import type {
  Artist,
  ArtistFilters,
  MusicCatalog,
  MusicGenre,
} from '@/shared/types/music-catalog'
import { analyticsUrl } from '@/utils/analytics-url'
import { artistCatalogQuery } from '@/utils/artist-catalog-url'
import { cityPassportUrl } from '@/utils/city-urls'
import { filterArtists } from '@/utils/filter-artists'

import { ArtistPreview } from './ArtistPreview/ArtistPreview'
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
import { useGenreMapLayer } from './use-genre-map-layer'
import { MAP_ZOOM_STEP, useMapNavigation } from './use-map-navigation'
import type { MapCamera } from './use-map-navigation'

import styles from './MusicMap.module.scss'

const EMPTY_ARTISTS: readonly Artist[] = []

type MapResults =
  | { kind: 'place'; place: MapPlace; genre?: MusicGenre | null }
  | { kind: 'genre' }

type PreviewSelection = {
  kind: 'artist'
  artist: CatalogArtist
  city?: Extract<MapPlace, { kind: 'city' }>
  from: MapResults | 'search'
  camera: MapCamera
  previousLevel: MapLayerSettings['level']
}

type Selection = MapResults | PreviewSelection

function previewBackLabel(from: PreviewSelection['from']) {
  if (from === 'search') return 'К результатам поиска'
  if (from.kind === 'genre') return 'К географии жанра'
  return 'К списку исполнителей'
}

export function MusicMap() {
  const router = useRouter()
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
  const searchInput = useRef<HTMLInputElement>(null)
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
  const visibleArtist =
    !isMapOnly && selected?.kind === 'artist' ? selected : undefined
  const visibleGenre =
    !isMapOnly && selected?.kind === 'genre' ? activeGenre : undefined
  const catalogArtists = catalog?.artists ?? EMPTY_ARTISTS
  const filteredArtists = useMemo(
    () => filterArtists(catalogArtists, filters),
    [catalogArtists, filters]
  )
  const genreLayer = useGenreMapLayer(filters, layer)
  const baseLayerCounts = useMemo(
    () =>
      !filters.genreId && catalog
        ? getMapLayerCounts(filteredArtists, layer)
        : undefined,
    [catalog, filteredArtists, layer, filters.genreId]
  )
  const layerCounts = filters.genreId ? genreLayer.counts : baseLayerCounts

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

  function selectPlace(
    place: MapPlace,
    bounds?: MapBounds,
    genre?: MusicGenre | null
  ) {
    if (place.kind !== 'country') showLayerLevel(place.kind)
    setSelected({ kind: 'place', place, genre })
    if (bounds) {
      navigation.focusBounds(bounds)
    }
  }

  function selectSearchResult(result: MapSearchResult) {
    if (result.kind === 'region') {
      selectPlace(result.place, result.bounds)
    } else if (result.kind === 'artist') {
      openArtist(result.artist, 'search')
    } else {
      selectPlace(result.place)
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
      selected?.kind === 'artist' &&
      !filterArtists([selected.artist], next).length
    ) {
      setSelected(selected.city && { kind: 'place', place: selected.city })
    }

    setActiveTool(undefined)
    viewport.current?.focus()
  }

  function getProjectedCity(id: string) {
    return (details?.cities ?? world?.cities)?.find(
      ({ place }) => place.id === id
    )
  }

  function selectCity(
    city: Extract<MapPlace, { kind: 'city' }>,
    genre?: MusicGenre | null
  ) {
    const projectedCity = getProjectedCity(city.id)
    selectPlace(projectedCity?.place ?? city, undefined, genre)
    if (projectedCity) {
      navigation.focusPoint(projectedCity.position)
    }
    viewport.current?.focus()
  }

  function selectRankedCity(id: string) {
    const city = getProjectedCity(id)
    if (city) selectCity(city.place)
    else router.push(cityPassportUrl(id, filters.genreId))
  }

  function openArtist(artist: CatalogArtist, from: PreviewSelection['from']) {
    const { cityId, cityName, countryCode, regionId } = artist.origin ?? {}
    const projectedCity = cityId ? getProjectedCity(cityId) : undefined
    const city =
      projectedCity?.place ??
      (cityId && cityName && countryCode
        ? {
            kind: 'city' as const,
            id: cityId,
            name: cityName,
            countryCode,
            regionId,
          }
        : undefined)
    setSelected({
      kind: 'artist',
      artist,
      city,
      from,
      camera: navigation.getCamera(),
      previousLevel: layer.level,
    })
    if (city) showLayerLevel('city')
    if (
      projectedCity &&
      (from === 'search' || from.kind !== 'place' || from.place.id !== cityId)
    ) {
      navigation.focusPoint(projectedCity.position)
    }
  }

  function returnFromArtist({ from, camera, previousLevel }: PreviewSelection) {
    showLayerLevel(previousLevel)
    navigation.restoreCamera(camera)

    if (from === 'search') {
      setSelected(undefined)
      setActiveTool('search')
      searchInput.current?.focus()
    } else {
      setSelected(from)
      viewport.current?.focus()
    }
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

  return (
    <main
      className={styles.map}
      data-show-results={Boolean(
        visibleSelection || visibleGenre || visibleArtist
      )}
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
        {!isMapOnly && <SiteHeader floating />}
        <MapSearch
          world={world}
          details={details}
          artists={filteredArtists}
          catalog={catalog}
          filters={filters}
          layer={layer}
          activeTool={activeTool}
          input={searchInput}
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
        <MapControls
          canZoomIn={navigation.canZoomIn}
          canZoomOut={navigation.canZoomOut}
          isMapOnly={isMapOnly}
          onZoomIn={() => navigation.zoomBy(MAP_ZOOM_STEP)}
          onZoomOut={() => navigation.zoomBy(1 / MAP_ZOOM_STEP)}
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
          onKeyDown={navigation.handleMapKey}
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
              hasFilters={
                hasFilters && (!filters.genreId || layerCounts !== undefined)
              }
              selected={visibleArtist?.city ?? visibleSelection?.place}
              onSelect={isMapOnly ? undefined : selectPlace}
            />
          )}
        </svg>
        {!world && !mapError && <SkeletonMap />}
        {(isRegionLayerLoading || genreLayer.isLoading) && (
          <SkeletonStatus
            className={styles.status}
            label={
              genreLayer.isLoading
                ? 'Загружаем географию жанра…'
                : 'Загружаем регионы…'
            }
          >
            <Skeleton
              width={155}
              height={22}
              shape="pill"
              className={styles.layerSkeleton}
            />
          </SkeletonStatus>
        )}
        {hasMapDataError && (
          <div className={styles.status} role="status">
            {mapError
              ? 'Не удалось загрузить карту.'
              : 'Не удалось загрузить регионы и города.'}{' '}
            <button type="button" onClick={retryMapData}>
              Повторить
            </button>
          </div>
        )}
        {genreLayer.hasError && !hasMapDataError && (
          <div className={styles.status} role="status">
            Не удалось загрузить показатели слоя.{' '}
            <button type="button" onClick={genreLayer.retry}>
              Повторить
            </button>
          </div>
        )}
      </div>
      {visibleGenre && (
        <GenreResults
          key={artistCatalogQuery(filters).toString()}
          genre={visibleGenre}
          filters={filters}
          analyticsHref={analyticsUrl({ ...filters, tab: 'genres' })}
          onSelectCity={selectRankedCity}
          onSelectArtist={(artist) => openArtist(artist, { kind: 'genre' })}
          onClear={() => {
            clearGenre()
            viewport.current?.focus()
          }}
          onClose={closeResults}
        />
      )}
      {visibleSelection && (
        <PlaceResults
          key={`${visibleSelection.place.kind}:${visibleSelection.place.id}`}
          place={visibleSelection.place}
          activeGenre={activeGenre}
          initialGenre={visibleSelection.genre}
          filters={filters}
          onClose={closeResults}
          onSelectCity={selectCity}
        />
      )}
      {visibleArtist && (
        <ArtistPreview
          key={visibleArtist.artist.id}
          artist={visibleArtist.artist}
          filters={filters}
          backLabel={previewBackLabel(visibleArtist.from)}
          onBack={() => returnFromArtist(visibleArtist)}
          onClose={closeResults}
          onShowCity={selectCity}
          loadProfile={getArtistPreview}
        />
      )}
      <span className={styles.announcement} aria-live="polite">
        {visibleArtist
          ? `Выбран исполнитель: ${visibleArtist.artist.name}`
          : visibleGenre
            ? `Открыта география жанра «${visibleGenre.name}»`
            : visibleSelection &&
              `Выбрано место: ${visibleSelection.place.name}`}
        {hasFilters &&
          !filters.genreId &&
          `Исполнителей по выбранным фильтрам — ${filteredArtists.length}.`}
      </span>
    </main>
  )
}
