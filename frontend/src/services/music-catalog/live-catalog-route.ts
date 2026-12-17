import type { NextRequest } from 'next/server'

import { readArtistFilters } from '@/utils/artist-catalog-url'

import { getCityDirectoryPage } from './get-catalog-cities'
import {
  CatalogApiError,
  compareAnalyticsTerritories,
  getAnalyticsOptions,
  getAnalyticsOverview,
  getAnalyticsRankings,
  getCatalogArtistPreview,
  getCatalogFilterOptions,
  getCatalogRegionCities,
  getCatalogRelease,
  getCatalogTerritoryStats,
  getGenreSummary,
  getTourPreview,
  listArtistRecordings,
  listArtistReleases,
  listAnalyticsMapCounts,
  listCatalogArtists,
  listCatalogCities,
  listReleaseTracks,
  listTourGenres,
  listTourPartners,
} from './live-catalog-api'

function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function getLiveCatalogResponse(
  request: NextRequest,
  context: { params: Promise<{ resource: string[] }> }
) {
  const { resource } = await context.params
  const [section, artistId, media, releaseId, part] = resource
  const params = request.nextUrl.searchParams
  const cursor = params.get('cursor') ?? undefined
  try {
    if (resource.length === 1) {
      if (section === 'artists') {
        return json(
          await listCatalogArtists(
            readArtistFilters(params),
            params.get('q') ?? '',
            cursor
          )
        )
      }
      if (section === 'filters') return json(await getCatalogFilterOptions())
      if (section === 'city-directory')
        return json(await getCityDirectoryPage(cursor))
      if (section === 'cities')
        return json(await listCatalogCities(readArtistFilters(params)))
      if (section === 'genre-summary')
        return json(await getGenreSummary(readArtistFilters(params)))
      if (section === 'map-layer' || section === 'genre-layer') {
        const level = params.get('level')
        if (level !== 'city' && level !== 'region')
          throw new CatalogApiError(400)
        const filters = readArtistFilters(params)
        if (section === 'genre-layer' && !filters.genreId)
          throw new CatalogApiError(400)
        return json(await listAnalyticsMapCounts(filters, level))
      }
    }

    if (section === 'territories') {
      const [, kind, id, action] = resource
      if (resource.length === 4 && id) {
        if (action === 'stats' && (kind === 'city' || kind === 'region')) {
          return json(await getCatalogTerritoryStats(kind, id))
        }
        if (action === 'cities' && kind === 'region') {
          return json(
            await getCatalogRegionCities(id, readArtistFilters(params).genreId)
          )
        }
      }
    }

    if (section === 'analytics' && resource.length === 2) {
      const [, action] = resource
      const filters = readArtistFilters(params)
      if (action === 'options') return json(await getAnalyticsOptions())
      if (action === 'overview')
        return json(await getAnalyticsOverview(filters))
      if (action === 'map')
        return json(await listAnalyticsMapCounts(filters, 'region'))
      if (action === 'ranking' || action === 'compare') {
        const level = params.get('level')
        if (level !== 'city' && level !== 'region')
          throw new CatalogApiError(400)
        if (action === 'ranking')
          return json(await getAnalyticsRankings(filters, level, 8))
        return json(
          await compareAnalyticsTerritories(filters, level, params.getAll('id'))
        )
      }
    }

    if (section === 'tours') {
      const [, action, cityId] = resource
      if (resource.length === 2) {
        if (action === 'genres') return json(await listTourGenres())
        if (action === 'counts')
          return json(await listAnalyticsMapCounts({}, 'city'))
        if (action === 'preview')
          return json(await getTourPreview(params.getAll('city')))
      }
      if (resource.length === 3 && action === 'partners' && cityId) {
        return json(
          await listTourPartners(
            cityId,
            readArtistFilters(params),
            params.get('q') ?? '',
            cursor
          )
        )
      }
    }

    if (section === 'artists' && artistId) {
      if (resource.length === 3 && media === 'preview')
        return json(await getCatalogArtistPreview(artistId))
      if (resource.length === 3 && media === 'recordings')
        return json(await listArtistRecordings(artistId, cursor))
      if (resource.length === 3 && media === 'release-groups')
        return json(await listArtistReleases(artistId, cursor))
      if (resource.length === 4 && media === 'release-group') {
        const release = await getCatalogRelease(
          artistId,
          releaseId,
          params.get('includeGroup') === '1'
        )
        if (release) return json(release)
      }
      if (resource.length === 5 && media === 'releases' && part === 'tracks') {
        return json(await listReleaseTracks(artistId, releaseId, cursor))
      }
    }
    return json({ message: 'Данные не найдены.' }, 404)
  } catch (error) {
    if (error instanceof CatalogApiError && error.status === 404) {
      return json({ message: 'Данные не найдены.' }, 404)
    }
    if (error instanceof CatalogApiError && error.status === 400) {
      return json({ message: 'Некорректные параметры запроса.' }, 400)
    }
    return json({ message: 'Не удалось получить данные каталога.' }, 502)
  }
}
