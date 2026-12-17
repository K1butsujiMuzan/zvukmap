'use client'

import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { useCatalogResource } from '@/hooks/useCatalogResource'
import {
  getTourCounts,
  getTourGenres,
  getTourPreview,
} from '@/services/music-catalog/live-catalog-client'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import { artistCatalogQuery } from '@/utils/artist-catalog-url'
import { formatCount } from '@/utils/catalog-metrics'
import { MAX_TOUR_STOPS, tourUrl } from '@/utils/tour-url'

import { projectMapPoint } from '../MusicMap/project-map'
import {
  cityDistance,
  loadTourGeography,
  type TourCity,
  type TourGeography,
} from './tour-geography'
import { TourFilters } from './TourFilters'
import { TourFrame, TourPending } from './TourFrame'
import { TourMap } from './TourMap'
import { TourPartners } from './TourPartners'
import { TourRoute } from './TourRoute'

import styles from './Tours.module.scss'

const emptyCounts = new Map<string, number>()

export function TourBuilder() {
  const params = useSearchParams()
  const [geography, setGeography] = useState<TourGeography>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [showPartners, setShowPartners] = useState(false)
  const [filters, setFilters] = useState<ArtistFilters>({})
  const [query, setQuery] = useState('')
  const [partnerQuery, setPartnerQuery] = useState('')
  const [partnerCounts, setPartnerCounts] = useState<{
    key: string
    counts: Map<string, number>
  }>()
  const [distance, setDistance] = useState('')
  const [notice, setNotice] = useState('')
  const [fitRequest, setFitRequest] = useState<{ routeKey: string } | null>(
    null
  )
  const [mapOnly, setMapOnly] = useState(false)
  const stage = useRef<HTMLDivElement>(null)
  const { result: genreResult, retry: retryGenres } =
    useCatalogResource(getTourGenres)
  const { result: countsResult, retry: retryCounts } =
    useCatalogResource(getTourCounts)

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

  useEffect(() => {
    if (!showPartners) return
    const timer = setTimeout(() => setPartnerQuery(query.trim()), 250)
    return () => clearTimeout(timer)
  }, [showPartners, query])

  const selected = useMemo(
    () =>
      [...new Set(params.getAll('city'))]
        .slice(0, MAX_TOUR_STOPS)
        .flatMap((id) => {
          const city = geography?.cities.get(id)
          return city ? [city] : []
        }),
    [geography, params]
  )
  const routeQuery = new URLSearchParams(
    selected.map(({ id }) => ['city', id])
  ).toString()
  const loadRoute = useCallback(
    (signal: AbortSignal) => getTourPreview(routeQuery, signal),
    [routeQuery]
  )
  const { result: preview, retry: retryPreview } = useCatalogResource(
    routeQuery ? loadRoute : undefined
  )
  const route = useMemo(() => {
    if (preview.status !== 'ready') return selected
    const byId = new Map(selected.map((city) => [city.id, city]))
    return preview.data.flatMap((stop) => {
      const city = byId.get(stop.id)
      if (!city) return []
      const coordinates = stop.coordinates ?? city.coordinates
      return [
        {
          ...city,
          name: stop.name,
          coordinates,
          position: projectMapPoint(coordinates) ?? city.position,
          artistCount: stop.artistCount,
        },
      ]
    })
  }, [preview, selected])
  const routeIds = new Set(route.map(({ id }) => id))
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
  const candidateCities = route.filter(
    ({ id, regionId }) =>
      (!appliedFilters.cityId || appliedFilters.cityId === id) &&
      (!appliedFilters.regionId || appliedFilters.regionId === regionId)
  )
  const request = artistCatalogQuery(appliedFilters)
  if (partnerQuery) request.set('q', partnerQuery)
  const requestKey = request.toString()
  const countsKey = JSON.stringify([routeQuery, requestKey])
  const onPartnerCount = useCallback(
    (id: string, count: number) => {
      setPartnerCounts((current) => {
        const counts = current?.key === countsKey ? current.counts : emptyCounts
        return counts.get(id) === count
          ? current
          : {
              key: countsKey,
              counts: new Map([...counts, [id, count]]),
            }
      })
    },
    [countsKey]
  )
  const allCounts = useMemo(() => {
    const counts = new Map(
      countsResult.status === 'ready'
        ? countsResult.data.map(({ id, count }) => [id, count])
        : []
    )
    for (const city of route) {
      if (typeof city.artistCount === 'number')
        counts.set(city.id, city.artistCount)
    }
    return counts
  }, [countsResult, route])
  const waiting = query.trim() !== partnerQuery
  const mapCounts = showPartners
    ? !waiting && partnerCounts?.key === countsKey
      ? partnerCounts.counts
      : emptyCounts
    : allCounts
  const artistCount = route.every(
    ({ artistCount }) => typeof artistCount === 'number'
  )
    ? route.reduce((count, city) => count + (city.artistCount ?? 0), 0)
    : undefined
  const limit = Number(distance)
  const maximumDistance =
    Number.isSafeInteger(limit) && limit > 0 ? limit : undefined

  function currentIds() {
    const ids = new URLSearchParams(window.location.search).getAll('city')
    return [...new Set(ids)]
      .slice(0, MAX_TOUR_STOPS)
      .filter((id) => geography?.cities.has(id))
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
    if (ids.length >= MAX_TOUR_STOPS) {
      setNotice(`В маршрут можно добавить до ${MAX_TOUR_STOPS} городов.`)
      return
    }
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
    <TourFrame
      mapOnly={mapOnly}
      mapPending={!geography && !failed}
      stageRef={stage}
      stopCount={geography ? route.length : undefined}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && mapOnly) setMapOnly(false)
      }}
      map={
        geography && (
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
        )
      }
    >
      {geography ? (
        <>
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
            genres={genreResult.status === 'ready' ? genreResult.data : []}
            genresLoading={genreResult.status === 'loading'}
            retryGenres={
              genreResult.status === 'error' ? retryGenres : undefined
            }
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
          {routeQuery && preview.status === 'error' && (
            <div className={styles.loadError} role="status">
              <p>Не удалось загрузить данные маршрута.</p>
              <button
                className={styles.secondary}
                type="button"
                onClick={retryPreview}
              >
                Повторить
              </button>
            </div>
          )}
          {!showPartners &&
            countsResult.status === 'error' &&
            !route.length && (
              <div className={styles.loadError} role="status">
                <p>Не удалось загрузить счётчики городов.</p>
                <button
                  className={styles.secondary}
                  type="button"
                  onClick={retryCounts}
                >
                  Повторить
                </button>
              </div>
            )}
          {showPartners ? (
            <TourPartners
              route={route}
              eligible={candidateCities}
              query={query}
              request={requestKey}
              waiting={waiting}
              filters={appliedFilters}
              onQueryChange={setQuery}
              onShowRoute={() => setShowPartners(false)}
              onCount={onPartnerCount}
            />
          ) : (
            <TourRoute
              geography={geography}
              route={route}
              artistCount={artistCount}
              statsLoading={Boolean(routeQuery && preview.status === 'loading')}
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
        </>
      ) : (
        <TourPending
          onRetry={
            failed
              ? () => {
                  setFailed(false)
                  setAttempt((current) => current + 1)
                }
              : undefined
          }
        />
      )}
    </TourFrame>
  )
}
