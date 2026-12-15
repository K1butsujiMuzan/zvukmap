'use client'

import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

import { ThemeSwitch } from '@/components/ui/ThemeSwitch/ThemeSwitch'
import type { MapPlace } from '@/shared/types/map-place'

import { loadDetails, loadMap } from './data/load-map'
import { MapControls } from './MapControls/MapControls'
import { MapLayers } from './MapLayers'
import { PlaceResults } from './PlaceResults'
import { fitWorld, projectDetails, projectWorld } from './project-map'
import type { MapBounds, World, WorldDetails } from './project-map'
import { useMapNavigation } from './use-map-navigation'

import styles from './MusicMap.module.scss'

const ZOOM_STEP = 1.45

export function MusicMap() {
  const [world, setWorld] = useState<World>()
  const [details, setDetails] = useState<WorldDetails>()
  const [selected, setSelected] = useState<MapPlace>()
  const [isMapOnly, setIsMapOnly] = useState(false)
  const [mapError, setMapError] = useState(false)
  const [detailError, setDetailError] = useState(false)
  const viewport = useRef<SVGSVGElement>(null)
  const navigation = useMapNavigation(viewport)
  const { size, view } = navigation
  const needsDetails = Boolean(size.width && view.k / fitWorld(size) >= 1.6)
  const visibleSelection = isMapOnly ? undefined : selected

  useEffect(() => {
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
  }, [])

  useEffect(() => {
    if (!needsDetails || details) {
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
  }, [needsDetails, details])

  function selectPlace(place: MapPlace, bounds?: MapBounds) {
    setSelected(place)
    if (bounds) {
      navigation.focusBounds(bounds)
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
      data-show-results={Boolean(visibleSelection)}
      onKeyDown={handleEscape}
    >
      <div className={styles.stage} data-map-only={isMapOnly}>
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
              selected={visibleSelection}
              onSelect={isMapOnly ? undefined : selectPlace}
            />
          )}
        </svg>
        {(mapError || (needsDetails && detailError)) && (
          <p className={styles.status} role="status">
            {mapError
              ? 'Не удалось загрузить карту. Обновите страницу.'
              : 'Не удалось загрузить регионы и города. Попробуйте приблизить карту ещё раз.'}
          </p>
        )}
      </div>
      {visibleSelection && (
        <PlaceResults place={visibleSelection} onClose={closeResults} />
      )}
      <span className={styles.announcement} aria-live="polite">
        {visibleSelection ? `Выбрано место: ${visibleSelection.name}` : ''}
      </span>
    </main>
  )
}
