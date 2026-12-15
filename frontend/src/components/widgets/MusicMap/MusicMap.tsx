'use client'

import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'

import { ThemeSwitch } from '@/components/ui/ThemeSwitch/ThemeSwitch'
import type { MapPlace } from '@/shared/types/map-place'

import { loadDetails, loadMap } from './data/load-map'
import { MapLayers } from './MapLayers'
import { PlaceResults } from './PlaceResults'
import { fitWorld, projectDetails, projectWorld } from './project-map'
import type { MapBounds, World, WorldDetails } from './project-map'
import { useMapNavigation } from './use-map-navigation'

import styles from './MusicMap.module.scss'

export function MusicMap() {
  const [world, setWorld] = useState<World>()
  const [details, setDetails] = useState<WorldDetails>()
  const [selected, setSelected] = useState<MapPlace>()
  const [mapError, setMapError] = useState(false)
  const [detailError, setDetailError] = useState(false)
  const viewport = useRef<SVGSVGElement>(null)
  const navigation = useMapNavigation(viewport)
  const { size, view } = navigation
  const needsDetails = Boolean(size.width && view.k / fitWorld(size) >= 1.6)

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

  function reset() {
    setSelected(undefined)
    navigation.resetView()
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
        navigation.zoomBy(1.45)
        break
      case '-':
        navigation.zoomBy(1 / 1.45)
        break
      case 'Home':
        reset()
        break
      case 'Escape':
        closeResults()
        break
      default:
        return
    }
    event.preventDefault()
  }

  return (
    <main className={styles.map} data-show-results={Boolean(selected)}>
      <div className={styles.stage}>
        <div className={styles.themeControl}>
          <ThemeSwitch />
        </div>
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
            if (event.target === event.currentTarget) {
              setSelected(undefined)
            }
          }}
          onDoubleClick={(event) => {
            if (event.target === event.currentTarget) {
              reset()
            }
          }}
        >
          {world && size.width > 0 && (
            <MapLayers
              world={world}
              details={details}
              size={size}
              view={view}
              selected={selected}
              onSelect={selectPlace}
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
      {selected && <PlaceResults place={selected} onClose={closeResults} />}
      <span className={styles.announcement} aria-live="polite">
        {selected ? `Выбрано место: ${selected.name}` : ''}
      </span>
    </main>
  )
}
