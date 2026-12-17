import { useLayoutEffect, useRef } from 'react'

import { formatCount } from '@/utils/catalog-metrics'

import { DEFAULT_MAP_LAYER } from '../MusicMap/map-layer-settings'
import { MapControls } from '../MusicMap/MapControls/MapControls'
import { MapLayers } from '../MusicMap/MapLayers'
import {
  fitWorld,
  projectMapLine,
  type MapPoint,
} from '../MusicMap/project-map'
import { MAP_ZOOM_STEP, useMapNavigation } from '../MusicMap/use-map-navigation'
import mapStyles from '../MusicMap/MusicMap.module.scss'
import {
  cityDistance,
  type TourCity,
  type TourGeography,
} from './tour-geography'

import styles from './Tours.module.scss'

export function TourMap({
  geography,
  route,
  counts,
  partners,
  maximumDistance,
  fitRequest,
  mapOnly,
  onToggleMapOnly,
  onToggleCity,
}: {
  geography: TourGeography
  route: readonly TourCity[]
  counts: ReadonlyMap<string, number>
  partners: boolean
  maximumDistance?: number
  fitRequest: { routeKey: string } | null
  mapOnly: boolean
  onToggleMapOnly: () => void
  onToggleCity: (city: TourCity) => void
}) {
  const viewport = useRef<SVGSVGElement>(null)
  const lastFit = useRef<typeof fitRequest | undefined>(undefined)
  const navigation = useMapNavigation(viewport)
  const { view, size } = navigation

  useLayoutEffect(() => {
    if (
      !navigation.size.width ||
      lastFit.current === fitRequest ||
      (fitRequest &&
        fitRequest.routeKey !== route.map(({ id }) => id).join(','))
    )
      return
    lastFit.current = fitRequest
    if (!route.length && fitRequest) navigation.resetView()
    const points = route
    if (points.length === 1) {
      navigation.focusPoint(points[0].position)
    } else if (points.length > 1) {
      const left = Math.min(...points.map(({ position }) => position[0]))
      const right = Math.max(...points.map(({ position }) => position[0]))
      const top = Math.min(...points.map(({ position }) => position[1]))
      const bottom = Math.max(...points.map(({ position }) => position[1]))
      navigation.focusBounds(
        [
          [left, top],
          [right, bottom],
        ],
        1
      )
    }
  }, [fitRequest, navigation, route])

  const byPosition = new Map(route.map(({ id }, index) => [id, index + 1]))
  const routeCities = new Map(route.map((city) => [city.id, city]))
  const zoomLevel = size.width ? view.k / fitWorld(size) : 1
  const visibleRank = 1 + Math.floor(Math.log2(Math.max(1, zoomLevel)) * 2.6)
  const pins: { city: TourCity; order?: number; screen: MapPoint }[] = []

  if (size.width) {
    const candidates = [...geography.cities.values()]
      .filter(
        ({ id, rank }) =>
          byPosition.has(id) || counts.has(id) || rank <= visibleRank
      )
      .map((city) => routeCities.get(city.id) ?? city)
      .sort(
        (a, b) =>
          Number(byPosition.has(b.id)) - Number(byPosition.has(a.id)) ||
          (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) ||
          a.rank - b.rank
      )

    for (const city of candidates) {
      const order = byPosition.get(city.id)
      const screen = view.apply(city.position)
      const [x, y] = screen
      if (x < 10 || x > size.width - 10 || y < 10 || y > size.height - 10)
        continue
      if (
        !order &&
        pins.some(({ screen: [px, py] }) => Math.hypot(x - px, y - py) < 19)
      )
        continue
      pins.push({ city, order, screen })
    }
  }

  return (
    <>
      <MapControls
        canZoomIn={navigation.canZoomIn}
        canZoomOut={navigation.canZoomOut}
        isMapOnly={mapOnly}
        onZoomIn={() => navigation.zoomBy(MAP_ZOOM_STEP)}
        onZoomOut={() => navigation.zoomBy(1 / MAP_ZOOM_STEP)}
        onResetView={() => navigation.resetView()}
        onToggleMapOnly={onToggleMapOnly}
      />
      <svg
        ref={viewport}
        className={`${mapStyles.viewport} ${styles.viewport}`}
        viewBox={
          size.width && size.height
            ? `0 0 ${size.width} ${size.height}`
            : undefined
        }
        role="group"
        aria-label="Карта гастрольного маршрута"
        tabIndex={0}
        onKeyDown={navigation.handleMapKey}
      >
        {size.width > 0 && (
          <>
            <MapLayers
              world={geography.world}
              details={geography.details}
              size={size}
              view={view}
              layer={DEFAULT_MAP_LAYER}
              hasFilters={false}
            />
            <g transform={view.toString()} aria-hidden="true">
              {route.slice(1).map((city, index) => {
                const from = route[index]
                const overLimit =
                  maximumDistance !== undefined &&
                  cityDistance(from, city) > maximumDistance
                return (
                  <path
                    key={`${from.id}-${city.id}`}
                    className={styles.routeLine}
                    data-over-limit={overLimit || undefined}
                    d={projectMapLine([from.coordinates, city.coordinates])}
                  />
                )
              })}
            </g>
            <g aria-hidden="true" data-map-only={mapOnly || undefined}>
              {pins.map(({ city, order, screen: [x, y] }) => {
                if (!order && !counts.get(city.id)) return null
                const gap = order ? 15 : 10
                const fitsRight =
                  x + gap + city.name.length * 6.7 <= size.width - 6
                return (
                  <text
                    key={city.id}
                    className={styles.pinLabel}
                    x={fitsRight ? x + gap : x - gap}
                    y={y}
                    textAnchor={fitsRight ? 'start' : 'end'}
                    dy="0.35em"
                    onClick={mapOnly ? undefined : () => onToggleCity(city)}
                  >
                    {city.name}
                  </text>
                )
              })}
            </g>
            {pins.map(({ city, order, screen: [x, y] }) => {
              const count = counts.get(city.id)
              const description =
                count === undefined
                  ? undefined
                  : `${partners ? 'Показано партнёров' : 'Исполнители'} — ${formatCount(count)}`
              return (
                <g
                  key={city.id}
                  transform={`translate(${x} ${y})`}
                  className={styles.pin}
                  data-in-route={Boolean(order) || undefined}
                  data-has-catalog={Boolean(count) || undefined}
                  role={mapOnly ? undefined : 'button'}
                  aria-hidden={mapOnly || undefined}
                  aria-label={mapOnly ? undefined : city.name}
                  aria-pressed={mapOnly ? undefined : Boolean(order)}
                  aria-description={mapOnly ? undefined : description}
                  tabIndex={mapOnly ? undefined : 0}
                  onClick={mapOnly ? undefined : () => onToggleCity(city)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      onToggleCity(city)
                    }
                  }}
                >
                  <title>
                    {city.name}
                    {description && ` · ${description}`}
                  </title>
                  <circle className={styles.hitArea} r="14" />
                  <circle
                    className={styles.pinDot}
                    r={order ? 10 : count ? 6 : 3.5}
                  />
                  {order && (
                    <text
                      className={styles.stopNumber}
                      dy="0.35em"
                      textAnchor="middle"
                    >
                      {order}
                    </text>
                  )}
                </g>
              )
            })}
          </>
        )}
      </svg>
    </>
  )
}
