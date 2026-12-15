'use client'

import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'

import { SiteHeader } from '@/components/layouts/SiteHeader/SiteHeader'
import type { ArtistFilters, MusicCatalog } from '@/shared/types/music-catalog'
import { formatCount } from '@/utils/catalog-metrics'
import { filterArtists } from '@/utils/filter-artists'
import { tourUrl } from '@/utils/tour-url'

import { searchArtists } from '../Artists/catalog-search'
import { countArtistsByCity } from '../MusicMap/data/catalog-geography'
import { MapIcon } from '../MusicMap/MapIcon'
import { SectionSidebar } from '../MusicMap/MapSidebar/MapSidebar'
import {
  cityDistance,
  loadTourGeography,
  type TourCity,
  type TourGeography,
} from './tour-geography'
import { TourFilters } from './TourFilters'
import { TourMap } from './TourMap'
import { TourPartners } from './TourPartners'
import { TourRoute } from './TourRoute'

import styles from './Tours.module.scss'

export function TourBuilder({ catalog }: { catalog: MusicCatalog }) {
  const params = useSearchParams()
  const [geography, setGeography] = useState<TourGeography>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [showPartners, setShowPartners] = useState(false)
  const [filters, setFilters] = useState<ArtistFilters>({})
  const [query, setQuery] = useState('')
  const [distance, setDistance] = useState('')
  const [notice, setNotice] = useState('')
  const [fitRequest, setFitRequest] = useState<{ routeKey: string } | null>(
    null
  )
  const [mapOnly, setMapOnly] = useState(false)
  const stage = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    loadTourGeography()
      .then((data) => {
        if (active) setGeography(data)
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [attempt])

  const route = useMemo(
    () =>
      [...new Set(params.getAll('city'))].flatMap((id) => {
        const city = geography?.cities.get(id)
        return city ? [city] : []
      }),
    [geography, params]
  )
  const routeIds = new Set(route.map(({ id }) => id))
  const routeArtists = catalog.artists.filter(({ origin }) =>
    routeIds.has(origin.cityId)
  )
  const routeRegion = route.some(
    ({ regionId }) => regionId === filters.regionId
  )
    ? filters.regionId
    : undefined
  const appliedFilters = {
    ...filters,
    regionId: routeRegion,
    cityId: routeIds.has(filters.cityId ?? '') ? filters.cityId : undefined,
  }
  const matches = searchArtists(
    filterArtists(routeArtists, appliedFilters),
    query
  )
  const allCounts = useMemo(
    () =>
      new Map(
        [...countArtistsByCity(catalog.artists)].map(([id, { count }]) => [
          id,
          count,
        ])
      ),
    [catalog.artists]
  )
  const mapCounts = showPartners
    ? new Map(
        [...countArtistsByCity(matches)].map(([id, { count }]) => [id, count])
      )
    : allCounts
  const limit = Number(distance)
  const maximumDistance =
    Number.isSafeInteger(limit) && limit > 0 ? limit : undefined

  function currentIds() {
    const ids = new URLSearchParams(window.location.search).getAll('city')
    return [...new Set(ids)].filter((id) => geography?.cities.has(id))
  }

  function applyRoute(ids: readonly string[]) {
    const url = tourUrl(ids)
    if (url !== `${window.location.pathname}${window.location.search}`) {
      window.history.pushState(null, '', url)
    }
    setNotice('')
  }

  function addCity(city: TourCity, fit = false) {
    const ids = currentIds()
    if (ids.includes(city.id)) return
    const previous = geography?.cities.get(ids.at(-1) ?? '')
    if (maximumDistance && previous) {
      const length = cityDistance(previous, city)
      if (length > maximumDistance) {
        setNotice(
          `${previous.name} → ${city.name} — ${formatCount(length)} км. Лимит ${formatCount(maximumDistance)} км.`
        )
        return
      }
    }
    const updated = [...ids, city.id]
    applyRoute(updated)
    if (fit) setFitRequest({ routeKey: updated.join(',') })
  }

  function removeCity(id: string) {
    applyRoute(currentIds().filter((cityId) => cityId !== id))
  }

  function moveCity(id: string, offset: -1 | 1) {
    const ids = currentIds()
    const index = ids.indexOf(id)
    const target = index + offset
    if (index < 0 || target < 0 || target >= ids.length) return
    ids.splice(index, 1)
    ids.splice(target, 0, id)
    applyRoute(ids)
  }

  function showRouteOnMap() {
    setFitRequest({ routeKey: currentIds().join(',') })
    if (window.matchMedia('(width <= 850px)').matches) {
      stage.current?.scrollIntoView({ block: 'start' })
    }
  }

  return (
    <main
      className={styles.planner}
      data-map-only={mapOnly || undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && mapOnly) setMapOnly(false)
      }}
    >
      {!mapOnly && <SiteHeader floating />}
      <div ref={stage} className={styles.stage}>
        {!mapOnly && (
          <div className={styles.sidebar}>
            <SectionSidebar current="tours" />
          </div>
        )}
        <TourMap
          geography={geography}
          route={route}
          counts={mapCounts}
          partners={showPartners}
          maximumDistance={maximumDistance}
          fitRequest={fitRequest}
          mapOnly={mapOnly}
          onToggleMapOnly={() => setMapOnly((current) => !current)}
          onToggleCity={(city) =>
            routeIds.has(city.id) ? removeCity(city.id) : addCity(city)
          }
        />
        {!mapOnly && (
          <div className={styles.mapFooter}>
            <details className={styles.legend}>
              <summary>
                <MapIcon name="info" />
                Обозначения
              </summary>
              <ul>
                <li>Точка · город</li>
                <li>Номер · остановка маршрута</li>
                <li>Линия · участок между городами</li>
              </ul>
            </details>
            <span>Городов · {formatCount(route.length)}</span>
          </div>
        )}
        {!geography && (
          <div className={styles.mapStatus} role="status">
            {failed ? (
              <>
                <p>Не удалось загрузить карту.</p>
                <button
                  className={styles.secondary}
                  type="button"
                  onClick={() => {
                    setFailed(false)
                    setAttempt((current) => current + 1)
                  }}
                >
                  Повторить
                </button>
              </>
            ) : (
              'Загружаем карту…'
            )}
          </div>
        )}
      </div>

      {!mapOnly && (
        <aside className={styles.panel} aria-labelledby="tour-title">
          <header className={styles.panelHeading}>
            <MapIcon name="tours" />
            <h1 id="tour-title">Гастрольный конструктор</h1>
          </header>
          <div
            className={styles.tabs}
            role="group"
            aria-label="Режим конструктора"
          >
            <button
              type="button"
              aria-pressed={!showPartners}
              onClick={() => setShowPartners(false)}
            >
              Маршрут
            </button>
            <button
              type="button"
              aria-pressed={showPartners}
              onClick={() => setShowPartners(true)}
            >
              Партнёры
            </button>
          </div>
          <TourFilters
            route={route}
            genres={catalog.genres}
            filters={appliedFilters}
            distance={distance}
            onChange={setFilters}
            onDistanceChange={(value) => {
              setNotice('')
              setDistance(value)
            }}
          />
          {notice && (
            <p className={styles.notice} role="status">
              {notice}
            </p>
          )}
          {showPartners ? (
            <TourPartners
              route={route}
              artists={matches}
              query={query}
              filters={appliedFilters}
              onQueryChange={setQuery}
              onShowRoute={() => setShowPartners(false)}
            />
          ) : (
            <TourRoute
              geography={geography}
              route={route}
              artistCount={routeArtists.length}
              maximumDistance={maximumDistance}
              onAdd={(city) => addCity(city, true)}
              onRemove={removeCity}
              onMove={moveCity}
              onClear={() => {
                applyRoute([])
                setFitRequest({ routeKey: '' })
              }}
              onShowPartners={() => setShowPartners(true)}
              onFit={showRouteOnMap}
            />
          )}
          {routeArtists.some(({ isDemo }) => isDemo) && (
            <p className={styles.muted}>
              Каталог содержит демонстрационные данные
            </p>
          )}
        </aside>
      )}
    </main>
  )
}
