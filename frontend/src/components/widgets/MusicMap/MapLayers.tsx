import type { ZoomTransform } from 'd3-zoom'
import { useId } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'

import type { MapPlace } from '@/shared/types/map-place'

import { MAP_METRICS } from './map-layer-settings'
import type { MapLayerCounts, MapLayerSettings } from './map-layer-settings'
import { fitWorld } from './project-map'
import type {
  MapBounds,
  MapPoint,
  MapSize,
  World,
  WorldDetails,
} from './project-map'

import styles from './MusicMap.module.scss'

type Props = {
  world: World
  details?: WorldDetails
  size: MapSize
  view: ZoomTransform
  layer: MapLayerSettings
  layerCounts?: MapLayerCounts
  hasFilters: boolean
  selected?: MapPlace
  onSelect?: (place: MapPlace) => void
}

function overlaps(
  [[left, top], [right, bottom]]: MapBounds,
  bounds: MapBounds
) {
  return (
    left <= bounds[1][0] &&
    right >= bounds[0][0] &&
    top <= bounds[1][1] &&
    bottom >= bounds[0][1]
  )
}

export function MapLayers({
  world,
  details,
  size,
  view,
  layer,
  layerCounts,
  hasFilters,
  selected,
  onSelect,
}: Props) {
  const { width, height } = size
  const zoomLevel = view.k / fitWorld(size)
  const isRegionLayer = layer.level === 'region'
  const isHeatmap = layer.visualization === 'heatmap'
  const heatId = useId()
  const maximum = layerCounts?.maximum ?? 0
  const selectedCityId = selected?.kind === 'city' ? selected.id : undefined
  const viewport: MapBounds = [
    view.invert([0, 0]),
    view.invert([width, height]),
  ]
  const countries = world.countries.filter(({ bounds }) =>
    overlaps(bounds, viewport)
  )
  const countAt = (id: string) => layerCounts?.counts.get(id) ?? 0
  const countDescription = (count: number) =>
    `Количество ${MAP_METRICS[layer.metric].countLabel} — ${count}`
  const sizeForCount = (count: number) =>
    maximum > 0 ? Math.sqrt(count / maximum) : 0
  const regions =
    details?.regions.filter(
      ({ bounds, place }) =>
        (zoomLevel >= 1.65 || (isRegionLayer && countAt(place.id) > 0)) &&
        overlaps(bounds, viewport)
    ) ?? []

  const cityRank = 1 + Math.floor(Math.log2(Math.max(1, zoomLevel)) * 2.6)
  const allCities = details?.cities ?? world.cities
  const citySource = isRegionLayer
    ? selectedCityId
      ? allCities.filter(({ place }) => place.id === selectedCityId)
      : []
    : allCities
  const visibleCities = citySource
    .flatMap((city) => {
      const count = isRegionLayer ? 0 : countAt(city.place.id)
      const isSelected = city.place.id === selectedCityId
      if (hasFilters && count === 0 && !isSelected) {
        return []
      }

      if (
        !hasFilters &&
        !isSelected &&
        city.rank > cityRank &&
        !(count > 0 && zoomLevel >= 2.5)
      ) {
        return []
      }

      const [x, y] = view.apply(city.position)
      return x >= 8 && x <= width - 8 && y >= 8 && y <= height - 8
        ? [{ ...city, count, screen: [x, y] as MapPoint }]
        : []
    })
    .sort(
      (a, b) =>
        Number(b.place.id === selectedCityId) -
          Number(a.place.id === selectedCityId) || b.count - a.count
    )

  const dots: MapPoint[] = []
  const labelBounds: MapBounds[] = []
  const reserveDot = ([x, y]: MapPoint) => {
    if (dots.some(([dotX, dotY]) => Math.hypot(x - dotX, y - dotY) < 20)) {
      return false
    }
    dots.push([x, y])
    return true
  }
  const reserveLabel = (name: string, [x, y]: MapPoint, centered: boolean) => {
    const textWidth = name.length * 6.7
    const left = centered ? x - textWidth / 2 : x
    const bounds: MapBounds = [
      [left - 3, y - 9],
      [left + textWidth + 3, y + 9],
    ]
    if (
      bounds[0][0] < 0 ||
      bounds[1][0] > width ||
      y < 9 ||
      y > height - 9 ||
      labelBounds.some((reserved) => overlaps(bounds, reserved)) ||
      dots.some(
        ([dotX, dotY]) =>
          dotX >= bounds[0][0] &&
          dotX <= bounds[1][0] &&
          dotY >= bounds[0][1] &&
          dotY <= bounds[1][1]
      )
    ) {
      return false
    }

    labelBounds.push(bounds)
    return true
  }

  const cities = visibleCities
    .filter(({ screen }) => reserveDot(screen))
    .map((city) => ({
      ...city,
      showName: reserveLabel(
        city.place.name,
        [city.screen[0] + 10, city.screen[1]],
        false
      ),
    }))

  const areaLabels = [
    ...countries.filter(
      ({ rank }) =>
        rank <= (width >= 700 ? 3 : 2) || (zoomLevel > 2 && rank <= 5)
    ),
    ...regions.filter(
      ({ bounds, place }) =>
        (zoomLevel >= 3 || (isRegionLayer && countAt(place.id) > 0)) &&
        (bounds[1][0] - bounds[0][0]) * view.k > 44
    ),
  ].flatMap(({ place, label }) => {
    const screen = view.apply(label)
    return reserveLabel(place.name, screen, true) ? [{ place, screen }] : []
  })

  const selectedArea =
    selected?.kind === 'region'
      ? details?.regions.find(({ place }) => place.id === selected.id)
      : selected?.kind === 'country'
        ? world.countries.find(({ place }) => place.id === selected.id)
        : undefined

  function placeControl(place: MapPlace, tabIndex = 0) {
    if (!onSelect) {
      return { 'aria-hidden': true }
    }

    return {
      role: 'button',
      'aria-label': place.name,
      'aria-pressed': selected?.id === place.id,
      tabIndex,
      onClick: () => onSelect(place),
      onKeyDown: (event: KeyboardEvent<SVGElement>) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect(place)
        }
      },
    }
  }

  return (
    <>
      <g transform={view.toString()}>
        <path className={styles.grid} d={world.grid} aria-hidden="true" />
        {countries.map(({ place, path }) => (
          <path
            key={place.id}
            className={styles.country}
            d={path}
            data-country={place.id}
            {...placeControl(
              place,
              zoomLevel >= 1.65 && regions.length ? -1 : 0
            )}
          />
        ))}
        {regions.map(({ place, path }) => {
          const count = isRegionLayer ? countAt(place.id) : 0
          const description =
            isRegionLayer && layerCounts ? countDescription(count) : undefined
          const intensity = count > 0 ? 18 + 57 * sizeForCount(count) : 0
          return (
            <path
              key={place.id}
              className={styles.region}
              d={path}
              data-region={place.id}
              data-heat={isHeatmap && count > 0 ? true : undefined}
              style={
                intensity > 0
                  ? ({
                      '--region-intensity': `${intensity}%`,
                      '--region-heat': `${100 * sizeForCount(count)}%`,
                    } as CSSProperties)
                  : undefined
              }
              {...placeControl(place)}
              aria-description={onSelect ? description : undefined}
            >
              {description && (
                <title>
                  {place.name} · {description}
                </title>
              )}
            </path>
          )
        })}
        <path className={styles.lakes} d={world.lakes} aria-hidden="true" />
        {selectedArea && (
          <path
            className={styles.selectedOutline}
            d={selectedArea.path}
            aria-hidden="true"
          />
        )}
      </g>
      {isHeatmap && !isRegionLayer && maximum > 0 && (
        <g aria-hidden="true" pointerEvents="none">
          <defs>
            <radialGradient id={heatId}>
              <stop stopColor="#ffba52" />
              <stop offset=".34" stopColor="#29ccca" stopOpacity=".78" />
              <stop offset="1" stopColor="#29ccca" stopOpacity="0" />
            </radialGradient>
          </defs>
          {cities.map(({ place, count, screen: [cx, cy] }) => {
            if (!count) return null
            const weight = sizeForCount(count)
            return (
              <circle
                key={place.id}
                cx={cx}
                cy={cy}
                r={13 + 36 * weight}
                opacity={0.28 + 0.62 * weight}
                fill={`url(#${heatId})`}
              />
            )
          })}
        </g>
      )}
      <g className={styles.areaLabels} aria-hidden="true">
        {areaLabels.map(({ place, screen: [x, y] }) => (
          <text
            key={place.id}
            x={x}
            y={y}
            dy="0.35em"
            textAnchor="middle"
            data-kind={place.kind}
          >
            {place.name}
          </text>
        ))}
      </g>
      <g>
        {cities.map(({ place, count, screen: [x, y], showName }) => {
          const description =
            !isRegionLayer && layerCounts ? countDescription(count) : undefined
          const radius =
            !isHeatmap && count > 0 ? 4 + 4 * sizeForCount(count) : 2.6
          return (
            <g
              key={place.id}
              className={styles.marker}
              transform={`translate(${x} ${y})`}
              data-city={place.id}
              data-has-artists={count > 0}
              {...placeControl(place)}
              aria-description={onSelect ? description : undefined}
            >
              {description && (
                <title>
                  {place.name} · {description}
                </title>
              )}
              <circle className={styles.markerArea} r="9" />
              <circle className={styles.markerDot} r={radius} />
              {showName && (
                <text className={styles.cityLabel} x="10" dy="0.35em">
                  {place.name}
                </text>
              )}
            </g>
          )
        })}
      </g>
    </>
  )
}
