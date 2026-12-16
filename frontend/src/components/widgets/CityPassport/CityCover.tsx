import { geoGraticule, geoMercator, geoPath } from 'd3-geo'
import Link from 'next/link'

import { CityPhoto, getCityPhoto } from '@/components/ui/CityPhoto/CityPhoto'
import type { CityPassportData } from '@/services/music-catalog/get-city-passport'
import { cityMapUrl } from '@/utils/city-urls'

import { MapIcon } from '../MusicMap/MapIcon'

import styles from './CityPassport.module.scss'

const WIDTH = 640
const HEIGHT = 260

export function CityCover({ city }: { city: CityPassportData }) {
  const photo = getCityPhoto(city.id)
  if (photo) {
    return (
      <CityPhoto
        photo={photo}
        className={styles.cover}
        sizes="(max-width: 720px) 100vw, (max-width: 1300px) 45vw, 650px"
        priority
      />
    )
  }

  if (!city.coordinates) {
    return (
      <div className={styles.cover} data-empty aria-hidden="true">
        <MapIcon name="location" />
      </div>
    )
  }

  const projection = geoMercator()
    .rotate([-city.coordinates[0], 0])
    .center([0, city.coordinates[1]])
    .translate([WIDTH / 2, HEIGHT / 2])
    .scale(600)
    .clipExtent([
      [0, 0],
      [WIDTH, HEIGHT],
    ])
  const path = geoPath(projection).digits(1)

  const drawing = (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      {city.country && (
        <path
          className={styles.coverLand}
          d={path(city.country) ?? undefined}
        />
      )}
      {city.region && (
        <path
          className={styles.coverRegion}
          d={path(city.region) ?? undefined}
        />
      )}
      <path
        className={styles.coverGrid}
        d={path(geoGraticule().step([4, 4])()) ?? undefined}
      />
      <circle
        className={styles.coverRing}
        cx={WIDTH / 2}
        cy={HEIGHT / 2}
        r={13}
      />
      <circle
        className={styles.coverMarker}
        cx={WIDTH / 2}
        cy={HEIGHT / 2}
        r={5}
      />
    </svg>
  )

  return city.isOnMap ? (
    <Link
      className={styles.cover}
      href={cityMapUrl(city.id)}
      aria-label={`Показать город ${city.name} на карте`}
    >
      {drawing}
    </Link>
  ) : (
    <div className={styles.cover}>{drawing}</div>
  )
}
