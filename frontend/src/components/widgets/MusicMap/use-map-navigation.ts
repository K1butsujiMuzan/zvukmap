'use client'

import { select } from 'd3-selection'
import { zoom, zoomIdentity, zoomTransform } from 'd3-zoom'
import type { ZoomBehavior } from 'd3-zoom'
import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'

import { fitWorld, WORLD_HEIGHT, WORLD_WIDTH } from './project-map'
import type { MapBounds, MapPoint, MapSize } from './project-map'

const WORLD_CENTER: MapPoint = [WORLD_WIDTH / 2, WORLD_HEIGHT / 2]
const MAX_ZOOM = 72
const CITY_ZOOM = 16
export const MAP_ZOOM_STEP = 1.45

export type MapCamera = { center: MapPoint; zoom: number }

function centeredView(
  point: MapPoint,
  { width, height }: MapSize,
  scale: number
) {
  return zoomIdentity
    .translate(width / 2, height / 2)
    .scale(scale)
    .translate(-point[0], -point[1])
}

export function useMapNavigation(viewport: RefObject<SVGSVGElement | null>) {
  const navigation = useRef<ZoomBehavior<SVGSVGElement, unknown>>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [view, setView] = useState(zoomIdentity)
  const base = fitWorld(size)

  useEffect(() => {
    const element = viewport.current
    if (!element) {
      return
    }

    const svg = select(element)
    const behavior = zoom<SVGSVGElement, unknown>()
      .translateExtent([
        [-65, -55],
        [WORLD_WIDTH + 65, WORLD_HEIGHT + 55],
      ])
      .clickDistance(5)
      .on('zoom', ({ transform }) => setView(transform))

    svg.call(behavior).on('dblclick.zoom', null)
    navigation.current = behavior

    let previousSize: MapSize | undefined
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      if (!width || !height) {
        return
      }

      const nextSize = { width, height }
      const current = zoomTransform(element)
      const relativeZoom = previousSize ? current.k / fitWorld(previousSize) : 1
      const center = previousSize
        ? current.invert([previousSize.width / 2, previousSize.height / 2])
        : WORLD_CENTER
      const base = fitWorld(nextSize)

      behavior
        .extent([
          [0, 0],
          [width, height],
        ])
        .scaleExtent([base, base * MAX_ZOOM])
      previousSize = nextSize
      setSize(nextSize)
      svg.call(
        behavior.transform,
        centeredView(center, nextSize, base * relativeZoom)
      )
    })
    observer.observe(element)

    return () => {
      observer.disconnect()
      svg.on('.zoom', null)
      navigation.current = null
    }
  }, [viewport])

  function zoomBy(factor: number) {
    if (viewport.current && navigation.current) {
      select(viewport.current).call(navigation.current.scaleBy, factor)
    }
  }

  function panBy(x: number, y: number) {
    if (viewport.current && navigation.current) {
      select(viewport.current).call(
        navigation.current.translateBy,
        x / view.k,
        y / view.k
      )
    }
  }

  function centerOn(point: MapPoint, scale: number) {
    if (viewport.current && navigation.current && base > 0) {
      const transform = centeredView(point, size, scale)
      select(viewport.current).call(navigation.current.transform, transform)
    }
  }

  function resetView() {
    centerOn(WORLD_CENTER, base)
  }

  function getCamera(): MapCamera {
    return {
      center: view.invert([size.width / 2, size.height / 2]),
      zoom: base > 0 ? view.k / base : 1,
    }
  }

  function restoreCamera({ center, zoom }: MapCamera) {
    centerOn(center, base * zoom)
  }

  function focusPoint(point: MapPoint) {
    centerOn(point, base * CITY_ZOOM)
  }

  function focusBounds(
    [[left, top], [right, bottom]]: MapBounds,
    minimumZoom = 1.85
  ) {
    if (!Number.isFinite(left)) {
      return
    }

    const scale = Math.min(
      base * MAX_ZOOM,
      Math.max(
        base * minimumZoom,
        Math.min(
          (size.width * 0.84) / (right - left),
          (size.height * 0.78) / (bottom - top)
        )
      )
    )
    const point: MapPoint = [(left + right) / 2, (top + bottom) / 2]
    centerOn(point, scale)
  }

  function handleMapKey(event: KeyboardEvent<SVGSVGElement>) {
    const panStep = 48
    switch (event.key) {
      case 'ArrowLeft':
        panBy(panStep, 0)
        break
      case 'ArrowRight':
        panBy(-panStep, 0)
        break
      case 'ArrowUp':
        panBy(0, panStep)
        break
      case 'ArrowDown':
        panBy(0, -panStep)
        break
      case '+':
      case '=':
        zoomBy(MAP_ZOOM_STEP)
        break
      case '-':
        zoomBy(1 / MAP_ZOOM_STEP)
        break
      case 'Home':
        resetView()
        break
      default:
        return
    }
    event.preventDefault()
  }

  return {
    size,
    view,
    zoomBy,
    panBy,
    resetView,
    getCamera,
    restoreCamera,
    focusPoint,
    focusBounds,
    handleMapKey,
    canZoomIn: base > 0 && view.k < base * MAX_ZOOM,
    canZoomOut: base > 0 && view.k > base,
  }
}
