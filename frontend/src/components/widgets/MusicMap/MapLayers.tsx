import type { ZoomTransform } from 'd3-zoom'
import type { KeyboardEvent } from 'react'

import type { MapPlace } from '@/shared/types/map-place'

import { citiesWithArtists } from './data/artists'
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
  selected?: MapPlace
  onSelect: (place: MapPlace, bounds?: MapBounds) => void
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

function activate(event: KeyboardEvent<SVGElement>, onActivate: () => void) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    onActivate()
  }
}

export function MapLayers({
  world,
  details,
  size,
  view,
  selected,
  onSelect,
}: Props) {
  const { width, height } = size
  const zoomLevel = view.k / fitWorld(size)
  const viewport: MapBounds = [
    view.invert([0, 0]),
    view.invert([width, height]),
  ]
  const countries = world.countries.filter(({ bounds }) =>
    overlaps(bounds, viewport)
  )
  const regions =
    zoomLevel >= 1.65
      ? (details?.regions.filter(({ bounds }) => overlaps(bounds, viewport)) ??
        [])
      : []

  const cityRank = 1 + Math.floor(Math.log2(Math.max(1, zoomLevel)) * 2.6)
  const citySource = details?.cities ?? world.cities
  const visibleCities = citySource
    .flatMap((city) => {
      const important = citiesWithArtists.has(city.place.id)
      if (
        city.place.id !== selected?.id &&
        city.rank > cityRank &&
        !(important && zoomLevel >= 2.5)
      ) {
        return []
      }

      const [x, y] = view.apply(city.position)
      return x >= 8 && x <= width - 8 && y >= 8 && y <= height - 8
        ? [{ ...city, important, screen: [x, y] as MapPoint }]
        : []
    })
    .sort(
      (a, b) =>
        Number(b.place.id === selected?.id) -
          Number(a.place.id === selected?.id) ||
        Number(b.important) - Number(a.important)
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
      ({ bounds }) =>
        zoomLevel >= 3 && (bounds[1][0] - bounds[0][0]) * view.k > 44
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

  return (
    <>
      <g transform={view.toString()}>
        <path className={styles.grid} d={world.grid} aria-hidden="true" />
        {countries.map(({ place, path, focusBounds }) => (
          <path
            key={place.id}
            className={styles.country}
            d={path}
            data-country={place.id}
            role="button"
            aria-label={place.name}
            aria-pressed={selected?.id === place.id}
            tabIndex={regions.length ? -1 : 0}
            onClick={() => onSelect(place, focusBounds)}
            onKeyDown={(event) =>
              activate(event, () => onSelect(place, focusBounds))
            }
          />
        ))}
        {regions.map(({ place, path, focusBounds }) => (
          <path
            key={place.id}
            className={styles.region}
            d={path}
            data-region={place.id}
            role="button"
            aria-label={place.name}
            aria-pressed={selected?.id === place.id}
            tabIndex={0}
            onClick={() => onSelect(place, focusBounds)}
            onKeyDown={(event) =>
              activate(event, () => onSelect(place, focusBounds))
            }
          />
        ))}
        <path className={styles.lakes} d={world.lakes} aria-hidden="true" />
        {selectedArea && (
          <path
            className={styles.selectedOutline}
            d={selectedArea.path}
            aria-hidden="true"
          />
        )}
      </g>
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
        {cities.map(({ place, important, screen: [x, y], showName }) => (
          <g
            key={place.id}
            className={styles.marker}
            transform={`translate(${x} ${y})`}
            data-city={place.id}
            data-has-artists={important}
            role="button"
            aria-label={place.name}
            aria-pressed={selected?.id === place.id}
            tabIndex={0}
            onClick={() => onSelect(place)}
            onKeyDown={(event) => activate(event, () => onSelect(place))}
          >
            <circle className={styles.markerArea} r="9" />
            <circle className={styles.markerDot} r={important ? 3.8 : 2.6} />
            {showName && (
              <text className={styles.cityLabel} x="10" dy="0.35em">
                {place.name}
              </text>
            )}
          </g>
        ))}
      </g>
    </>
  )
}
