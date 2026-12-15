'use client'

import { select } from 'd3-selection'
import { zoom, zoomIdentity, zoomTransform } from 'd3-zoom'
import type { ZoomBehavior } from 'd3-zoom'
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

import { fitWorld, WORLD_HEIGHT, WORLD_WIDTH } from './project-map'
import type { MapBounds, MapPoint, MapSize } from './project-map'

const WORLD_CENTER: MapPoint = [WORLD_WIDTH / 2, WORLD_HEIGHT / 2]
const MAX_ZOOM = 72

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

  function resetView() {
    if (viewport.current && navigation.current && size.width) {
      const transform = centeredView(WORLD_CENTER, size, fitWorld(size))
      select(viewport.current).call(navigation.current.transform, transform)
    }
  }

  function focusBounds([[left, top], [right, bottom]]: MapBounds) {
    if (!viewport.current || !navigation.current || !Number.isFinite(left)) {
      return
    }

    const base = fitWorld(size)
    const scale = Math.min(
      base * MAX_ZOOM,
      Math.max(
        base * 1.85,
        Math.min(
          (size.width * 0.84) / (right - left),
          (size.height * 0.78) / (bottom - top)
        )
      )
    )
    const point: MapPoint = [(left + right) / 2, (top + bottom) / 2]
    select(viewport.current).call(
      navigation.current.transform,
      centeredView(point, size, scale)
    )
  }

  const base = fitWorld(size)

  return {
    size,
    view,
    zoomBy,
    panBy,
    resetView,
    focusBounds,
    canZoomIn: base > 0 && view.k < base * MAX_ZOOM,
    canZoomOut: base > 0 && view.k > base,
  }
}
