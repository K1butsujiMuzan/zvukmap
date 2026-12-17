import { cache } from 'react'

import { apiUrl } from '@/services/api-url'
import { ARTIST_AVAILABILITY_FILTERS } from '@/shared/constants/artist-filters'
import { catalogArtistId, catalogGenreId } from '@/shared/constants/catalog-ids'
import type {
  AnalyticsComparison,
  AnalyticsOptions,
  AnalyticsOverview,
  AnalyticsRankings,
  AnalyticsTerritory,
} from '@/shared/types/analytics'
import type {
  CatalogArtist,
  CatalogArtistPreview,
  CatalogFilterOptions,
  CatalogGenreSummary,
  CatalogImageAttribution,
  CatalogMapCount,
  CatalogOption,
  CatalogPage,
  CatalogProfile,
  CatalogRegionCities,
  CatalogRelease,
  CatalogTerritoryKind,
  CatalogTerritoryStats,
} from '@/shared/types/live-catalog'
import type {
  ArtistFilters,
  ArtistLink,
  MusicRelease,
  MusicTrack,
} from '@/shared/types/music-catalog'
import type { TourPartner, TourStop } from '@/shared/types/tours'
import { hasAvailabilityFilters } from '@/utils/filter-artists'
import { MAX_TOUR_STOPS } from '@/utils/tour-url'

const CATALOG_PAGE_SIZE = 12
const MEDIA_PAGE_SIZE = 16
const DIRECTORY_PAGE_SIZE = 1000

type Area = CatalogOption & {
  kind: 'country' | 'region' | 'city'
  countryCode?: string | null
  regionId?: string | null
}

type ApiTerritoryStats = Pick<
  CatalogTerritoryStats,
  'artistCount' | 'artistTypes'
> & {
  area: Area & {
    parent: { kind: Area['kind']; id: string } | null
    coordinates: [number, number] | null
  }
  genres: {
    distinctGenreCount: number
    items: (CatalogOption & { artistCount: number })[]
  } | null
}

type ApiRegionChildren = {
  childrenCount: number
  hasMore: boolean
  items: { area: Area; artistCount: number | null }[]
}

type RelatedArea = {
  type:
    | 'ASSOCIATED_AREA'
    | 'BIRTH'
    | 'FORMATION'
    | 'BASED_IN'
    | 'DEATH'
    | 'DISSOLUTION'
    | 'OTHER'
  area: Area
}

type ApiArtist = CatalogOption & {
  kind: 'PERSON' | 'GROUP' | null
  imageUrl?: string | null
  imageAttribution?: CatalogImageAttribution | null
  disambiguation?: string | null
  genres: CatalogOption[]
  geography: RelatedArea[]
  links: ApiLink[]
}

type ApiLink = {
  uri: string
  label: string | null
  kind: 'OFFICIAL_SITE' | 'SOCIAL' | 'MUSIC_LINK' | 'CONTACT'
}

type ApiArtistDetail = ApiArtist & {
  aliases: { name: string }[]
  activeFromYear: number | null
  images: { uri: string; attribution?: CatalogImageAttribution | null }[]
  members: CatalogOption[]
  groups: CatalogOption[]
}

type ApiRecording = {
  id: string
  title: string
  durationMs: number | null
  playback: {
    kind: 'EXTERNAL_LINK' | 'EMBED' | 'PREVIEW'
    uri: string
    expiresAt: string | null
  }[]
}

type ApiReleaseGroup = {
  id: string
  title: string
  kind: 'ALBUM' | 'EP' | 'SINGLE' | 'OTHER' | null
  firstReleaseYear: number | null
  cover?: { imageUrl: string; sourceUrl: string } | null
}

type ApiEdition = {
  id: string
  title: string
  releaseYear: number | null
}

type ApiReleaseTrack = {
  mediumPosition: number
  trackPosition: number
  displayNumber: string | null
  title: string | null
  durationMs: number | null
  recording: ApiRecording
}

export class CatalogApiError extends Error {
  constructor(readonly status: number) {
    super(`Catalog API responded with ${status}`)
  }
}

async function getApiData<T>(
  path: string,
  params = new URLSearchParams(),
  revalidate?: number,
  body?: string
) {
  const url = apiUrl(`/api/${path}`)
  url.search = params.toString()
  const response = await fetch(url, {
    headers: {
      Accept: 'application/json',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { method: 'POST', body } : {}),
    signal: AbortSignal.timeout(12_000),
    ...(revalidate ? { next: { revalidate } } : { cache: 'no-store' }),
  })

  if (!response.ok) throw new CatalogApiError(response.status)
  return (await response.json()) as T
}

function isNotFound(error: unknown) {
  return error instanceof CatalogApiError && error.status === 404
}

function numericId(id: string) {
  if (!/^\d{1,32}$/.test(id)) throw new CatalogApiError(404)
  return id
}

function areaId(id: string) {
  if (!/^[\w:-]{1,512}$/.test(id)) throw new CatalogApiError(400)
  return encodeURIComponent(id)
}

function safeLink(uri?: string | null, allowContact = false) {
  if (!uri) return undefined
  try {
    const url = new URL(uri)
    if (
      url.protocol === 'https:' ||
      url.protocol === 'http:' ||
      (allowContact && url.protocol === 'mailto:')
    ) {
      return url.href
    }
  } catch {
    return undefined
  }
}

function imageAttribution(attribution?: CatalogImageAttribution | null) {
  if (!attribution) return
  const filePageUrl = safeLink(attribution.filePageUrl)
  const licenseUrl = safeLink(attribution.licenseUrl)
  if (filePageUrl && licenseUrl) {
    return { ...attribution, filePageUrl, licenseUrl }
  }
}

const activeAreaTypes = new Set([
  'BIRTH',
  'FORMATION',
  'BASED_IN',
  'ASSOCIATED_AREA',
])

function mapArtist(
  entry: ApiArtist,
  filters: ArtistFilters = {}
): CatalogArtist {
  const preferredType = entry.kind === 'GROUP' ? 'FORMATION' : 'BIRTH'
  const activeGeography = entry.geography.filter(({ type }) =>
    activeAreaTypes.has(type)
  )
  const scopedGeography = activeGeography.filter(({ area }) => {
    if (filters.cityId) return area.id === filters.cityId
    if (filters.regionId)
      return area.id === filters.regionId || area.regionId === filters.regionId
    return !filters.countryCode || area.countryCode === filters.countryCode
  })
  const geography = scopedGeography.length ? scopedGeography : activeGeography
  const byKind = (kind: Area['kind']) =>
    geography.find(
      ({ area, type }) => area.kind === kind && type === preferredType
    )?.area ?? geography.find(({ area }) => area.kind === kind)?.area
  const city = byKind('city')
  const region = city
    ? activeGeography.find(
        ({ area }) => area.kind === 'region' && area.id === city.regionId
      )?.area
    : byKind('region')
  const area = city ?? region ?? byKind('country')
  const musicLinks = linksOfType(entry.links, 'MUSIC_LINK')
  const imageUrl = safeLink(entry.imageUrl)

  return {
    id: entry.id,
    name: entry.name,
    disambiguation: entry.disambiguation?.trim() || undefined,
    kind:
      entry.kind === 'GROUP'
        ? 'group'
        : entry.kind === 'PERSON'
          ? 'solo'
          : undefined,
    genres: entry.genres,
    imageUrl,
    imageAttribution: imageUrl
      ? imageAttribution(entry.imageAttribution)
      : undefined,
    listenUrl: musicLinks[0]?.url,
    listenLabel: musicLinks[0]?.label,
    musicLinks,
    profileUrl: linksOfType(entry.links, 'OFFICIAL_SITE')[0]?.url,
    socialLinks: linksOfType(entry.links, 'SOCIAL'),
    professionalContacts: linksOfType(entry.links, 'CONTACT'),
    origin: area
      ? {
          cityId: city?.id,
          cityName: city?.name,
          regionId: city?.regionId ?? region?.id,
          regionName: region?.name,
          countryCode: area.countryCode ?? undefined,
          areaName: area.name,
        }
      : undefined,
  }
}

function linksOfType(links: ApiLink[], kind: ApiLink['kind']): ArtistLink[] {
  const items = new Map<string, ArtistLink>()
  for (const { uri, label, kind: type } of links) {
    if (type !== kind) continue
    const url = safeLink(uri, kind === 'CONTACT')
    if (!url || items.has(url)) continue
    const location = new URL(url)
    items.set(url, {
      url,
      label:
        label?.trim() ||
        location.hostname.replace(/^www\./, '') ||
        'Электронная почта',
    })
  }
  return [...items.values()]
}

function mapRecording(entry: ApiRecording): MusicTrack {
  const now = Date.now()
  function playbackUrl(kind: ApiRecording['playback'][number]['kind']) {
    for (const playback of entry.playback) {
      if (
        playback.kind !== kind ||
        (playback.expiresAt && Date.parse(playback.expiresAt) <= now)
      )
        continue
      const url = safeLink(playback.uri)
      if (url) return url
    }
  }

  return {
    id: entry.id,
    title: entry.title,
    durationSeconds:
      entry.durationMs === null
        ? undefined
        : Math.round(entry.durationMs / 1000),
    listenUrl: playbackUrl('EXTERNAL_LINK'),
    previewUrl: playbackUrl('PREVIEW'),
  }
}

function mediaParams(cursor?: string) {
  const params = new URLSearchParams({ limit: String(MEDIA_PAGE_SIZE) })
  if (cursor) params.set('cursor', cursor)
  return params
}

export async function listCatalogArtists(
  filters: ArtistFilters,
  query: string,
  cursor?: string
) {
  const params = new URLSearchParams({
    limit: String(CATALOG_PAGE_SIZE),
  })
  const genreId = catalogGenreId(filters.genreId)
  if (genreId) params.set('genreIds', genreId)
  if (filters.countryCode) params.set('countryCode', filters.countryCode)
  if (filters.regionId) params.set('regionId', filters.regionId)
  if (filters.cityId) params.set('cityId', filters.cityId)
  if (filters.kind)
    params.set('artistKinds', filters.kind === 'group' ? 'GROUP' : 'PERSON')
  for (const { key, apiParam } of ARTIST_AVAILABILITY_FILTERS) {
    if (filters[key]) params.set(apiParam, 'true')
  }
  if (query.trim()) params.set('q', query.trim().slice(0, 128))
  if (cursor) params.set('cursor', cursor)

  const page = await getApiData<CatalogPage<ApiArtist>>('artists', params)
  return {
    items: page.items.map((entry) => mapArtist(entry, filters)),
    nextCursor: page.nextCursor,
  }
}

async function readDirectory<Item>(
  path: string,
  params = new URLSearchParams(),
  revalidate = 3600
) {
  const results: Item[] = []
  const cursors = new Set<string>()
  params.set('limit', String(DIRECTORY_PAGE_SIZE))
  for (;;) {
    const { items, nextCursor } = await getApiData<CatalogPage<Item>>(
      path,
      params,
      revalidate
    )
    results.push(...items)
    if (!nextCursor) return results
    if (cursors.has(nextCursor)) throw new CatalogApiError(502)
    cursors.add(nextCursor)
    params.set('cursor', nextCursor)
  }
}

function analyticsParams(filters: ArtistFilters) {
  if (hasAvailabilityFilters(filters)) throw new CatalogApiError(400)
  const params = new URLSearchParams()
  const genreId = catalogGenreId(filters.genreId)
  if (genreId) params.set('genreIds', genreId)
  if (filters.kind)
    params.set('artistKinds', filters.kind === 'group' ? 'GROUP' : 'PERSON')
  return params
}

function parentScope(
  params: URLSearchParams,
  filters: ArtistFilters,
  level: CatalogTerritoryKind
) {
  if (filters.regionId && level === 'city') {
    params.set('parentKind', 'region')
    params.set('parentId', filters.regionId)
  } else if (filters.countryCode) {
    params.set('parentKind', 'country')
    params.set('parentId', filters.countryCode)
  }
}

export function getAnalyticsOverview(filters: ArtistFilters) {
  const params = analyticsParams(filters)
  if (filters.cityId) {
    params.set('areaKind', 'city')
    params.set('areaId', filters.cityId)
  } else if (filters.regionId) {
    params.set('areaKind', 'region')
    params.set('areaId', filters.regionId)
  } else if (filters.countryCode) {
    params.set('areaKind', 'country')
    params.set('areaId', filters.countryCode)
  }
  return getApiData<AnalyticsOverview>('analytics/overview', params, 300)
}

export async function getAnalyticsRankings(
  filters: ArtistFilters,
  level: CatalogTerritoryKind,
  limit: number,
  overviewRequest?: Promise<AnalyticsOverview>
): Promise<AnalyticsRankings> {
  if (filters.cityId || (filters.regionId && level === 'region')) {
    const [overview, area] = await Promise.all([
      overviewRequest ?? getAnalyticsOverview(filters),
      getScopedRankingArea(filters, level),
    ])
    return {
      items:
        area && overview.artistCount
          ? [{ area, artistCount: overview.artistCount }]
          : [],
      hasMore: false,
    }
  }
  const params = analyticsParams(filters)
  params.set('kind', level)
  params.set('limit', String(limit))
  parentScope(params, filters, level)
  return getApiData<AnalyticsRankings>('analytics/rankings', params, 300)
}

async function getScopedRankingArea(
  filters: ArtistFilters,
  level: CatalogTerritoryKind
) {
  const city = filters.cityId
    ? (await getCatalogCityPassport(filters.cityId))?.area
    : undefined
  if (level === 'city') return city && { id: city.id, name: city.name }
  const regionId = city?.regionId ?? filters.regionId
  if (regionId) {
    const { area } = await readTerritoryPassport('region', regionId)
    return { id: area.id, name: area.name }
  }
}

export function compareAnalyticsTerritories(
  filters: ArtistFilters,
  level: CatalogTerritoryKind,
  ids: string[]
) {
  if (ids.length !== 2 || ids[0] === ids[1]) throw new CatalogApiError(400)
  const params = analyticsParams(filters)
  params.set('kind', level)
  for (const id of ids) params.append('ids', id)
  return getApiData<AnalyticsComparison>('analytics/compare', params, 300)
}

export async function getGenreSummary(
  filters: ArtistFilters
): Promise<CatalogGenreSummary> {
  if (!filters.genreId) throw new CatalogApiError(400)
  const overviewRequest = getAnalyticsOverview(filters)
  const [overview, ranking] = await Promise.all([
    overviewRequest,
    getAnalyticsRankings(filters, 'city', 50, overviewRequest),
  ])
  return {
    artistCount: overview.artistCount,
    cityCount: overview.geography?.cities ?? null,
    cities: ranking.items.map(({ area, artistCount }) => ({
      id: area.id,
      name: area.name,
      count: artistCount,
    })),
    hasMoreCities: ranking.hasMore,
  }
}

export async function listAnalyticsMapCounts(
  filters: ArtistFilters,
  level: CatalogTerritoryKind
): Promise<CatalogMapCount[]> {
  const params = analyticsParams(filters)
  if (filters.cityId || (filters.regionId && level === 'region')) {
    const { artistCount } = await getAnalyticsOverview(filters)
    if (!artistCount) return []
    const city = filters.cityId
    const id =
      level === 'city'
        ? city
        : city
          ? (await getCatalogCityPassport(city))?.area.regionId
          : filters.regionId
    return id ? [{ id, count: artistCount }] : []
  }
  params.set('kind', level)
  parentScope(params, filters, level)
  const counts = await readDirectory<{ id: string; count: number | null }>(
    'map/artist-counts',
    params,
    300
  )
  return counts.flatMap(({ id, count }) => (count ? [{ id, count }] : []))
}

function byOptionName(a: CatalogOption, b: CatalogOption) {
  return a.name.localeCompare(b.name, 'ru')
}

function toOptions(items: CatalogOption[]) {
  return items.map(({ id, name }) => ({ id, name })).sort(byOptionName)
}

export async function getAnalyticsOptions(): Promise<AnalyticsOptions> {
  const [genres, regions, cities, regionCounts, cityCounts] = await Promise.all(
    [
      listCatalogGenres(),
      listCatalogAreas('region'),
      listCatalogAreas('city'),
      listAnalyticsMapCounts({}, 'region'),
      listAnalyticsMapCounts({}, 'city'),
    ]
  )
  const regionNames = new Map(regions.map(({ id, name }) => [id, name]))
  function territoryOptions(
    areas: Area[],
    counts: CatalogMapCount[]
  ): AnalyticsTerritory[] {
    const byId = new Map(areas.map((area) => [area.id, area]))
    return counts
      .flatMap(({ id, count }) => {
        const area = byId.get(id)
        if (!area) return []
        const regionId = area.regionId ?? undefined
        return [
          {
            id,
            name: area.name,
            countryCode: area.countryCode ?? undefined,
            regionId,
            regionName: regionId ? regionNames.get(regionId) : undefined,
            count,
          },
        ]
      })
      .sort((a, b) => b.count - a.count || byOptionName(a, b))
  }
  return {
    genres: toOptions(genres),
    territories: {
      city: territoryOptions(cities, cityCounts),
      region: territoryOptions(regions, regionCounts),
    },
  }
}

export async function getCatalogFilterOptions(): Promise<CatalogFilterOptions> {
  const [genres, countries, regions] = await Promise.all([
    listCatalogGenres(),
    listCatalogAreas('country'),
    listCatalogAreas('region'),
  ])
  return {
    genres: toOptions(genres),
    countries: countries
      .map(({ id, name, countryCode }) => ({ id: countryCode ?? id, name }))
      .sort(byOptionName),
    regions: regions
      .map(({ id, name, countryCode }) => ({
        id,
        name,
        countryCode: countryCode ?? undefined,
      }))
      .sort(byOptionName),
  }
}

export function listCatalogAreas(kind: Area['kind']) {
  return readDirectory<Area>('geography/areas', new URLSearchParams({ kind }))
}

export function listCatalogCityCounts(cursor?: string) {
  const params = new URLSearchParams({
    kind: 'city',
    limit: String(DIRECTORY_PAGE_SIZE),
  })
  if (cursor) params.set('cursor', cursor)
  return getApiData<
    CatalogPage<{ kind: Area['kind']; id: string; count: number | null }>
  >('map/artist-counts', params, 300)
}

function listCatalogGenres() {
  return readDirectory<CatalogOption>('genres')
}

export async function listTourGenres() {
  return toOptions(await listCatalogGenres())
}

type TourPreview = {
  stops: {
    area: { id: string; name: string; coordinates: TourStop['coordinates'] }
    artistCount: number | null
  }[]
}

export async function getTourPreview(ids: string[]): Promise<TourStop[]> {
  if (!ids.length || ids.length > MAX_TOUR_STOPS) throw new CatalogApiError(400)
  ids.forEach(areaId)
  const { stops } = await getApiData<TourPreview>(
    'tours/preview',
    undefined,
    undefined,
    JSON.stringify({ cityIds: ids })
  )
  return stops.map(({ area, artistCount }) => ({ ...area, artistCount }))
}

type ApiTourPartner = Pick<
  ApiArtist,
  'id' | 'name' | 'kind' | 'genres' | 'links'
> &
  Pick<TourPartner, 'cityMatch'>

export async function listTourPartners(
  cityId: string,
  filters: ArtistFilters,
  query: string,
  cursor?: string
): Promise<CatalogPage<TourPartner>> {
  const params = analyticsParams({
    genreId: filters.genreId,
    kind: filters.kind,
  })
  params.set('limit', filters.hasSocialLinks ? '50' : '12')
  if (filters.hasProfessionalContacts) params.set('hasContacts', 'true')
  if (query.trim()) params.set('q', query.trim().slice(0, 128))
  if (cursor) params.set('cursor', cursor)
  const page = await getApiData<CatalogPage<ApiTourPartner>>(
    `tours/cities/${areaId(cityId)}/partners`,
    params
  )
  return {
    items: page.items
      .map((entry) => ({
        ...mapArtist({ ...entry, geography: [] }),
        cityMatch: entry.cityMatch,
      }))
      .filter(
        ({ socialLinks }) =>
          !filters.hasSocialLinks || Boolean(socialLinks?.length)
      ),
    nextCursor: page.nextCursor,
  }
}

export async function findCatalogGenre(id: string) {
  return (await listCatalogGenres()).find((genre) => genre.id === id)
}

export async function listCatalogCities({
  regionId,
  countryCode,
}: Pick<ArtistFilters, 'regionId' | 'countryCode'>) {
  const cities = await (regionId
    ? readDirectory<Area>(`geography/areas/region/${areaId(regionId)}/children`)
    : listCatalogAreas('city'))

  return toOptions(
    cities.filter(
      (area) =>
        area.kind === 'city' &&
        (!countryCode || area.countryCode === countryCode)
    )
  )
}

function readTerritoryPassport(kind: CatalogTerritoryKind, id: string) {
  return getApiData<ApiTerritoryStats>(
    `geography/areas/${kind}/${areaId(id)}/passport`,
    undefined,
    300
  )
}

function mapTerritoryStats({
  artistCount,
  artistTypes,
  genres,
}: ApiTerritoryStats): CatalogTerritoryStats {
  return {
    artistCount,
    artistTypes,
    genres: genres && {
      distinctGenreCount: genres.distinctGenreCount,
      items: genres.items.map(({ id, name, artistCount }) => ({
        genre: { id, name },
        count: artistCount,
      })),
    },
  }
}

export async function getCatalogTerritoryStats(
  kind: CatalogTerritoryKind,
  id: string
) {
  return mapTerritoryStats(await readTerritoryPassport(kind, id))
}

export async function getCatalogCityPassport(id: string) {
  if (!/^[\w:-]{1,512}$/.test(id)) return

  try {
    const passport = await readTerritoryPassport('city', id)
    return { area: passport.area, stats: mapTerritoryStats(passport) }
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
}

export async function getCatalogRegionCities(
  id: string,
  genreId?: string
): Promise<CatalogRegionCities> {
  const params = new URLSearchParams({ limit: '50' })
  if (genreId) params.set('genreIds', catalogGenreId(genreId) ?? genreId)
  const { items, childrenCount, hasMore } = await getApiData<ApiRegionChildren>(
    `geography/areas/region/${areaId(id)}/passport/children`,
    params,
    300
  )

  return {
    childrenCount,
    hasMore,
    items: items.flatMap(({ area, artistCount }) =>
      area.kind === 'city' && area.countryCode
        ? [
            {
              place: {
                kind: 'city' as const,
                id: area.id,
                name: area.name,
                countryCode: area.countryCode,
                regionId: area.regionId ?? id,
              },
              count: artistCount,
            },
          ]
        : []
    ),
  }
}

export async function listArtistRecordings(
  id: string,
  cursor?: string
): Promise<CatalogPage<MusicTrack>> {
  const page = await getApiData<CatalogPage<ApiRecording>>(
    `artists/${numericId(id)}/recordings`,
    mediaParams(cursor),
    300
  )
  return { items: page.items.map(mapRecording), nextCursor: page.nextCursor }
}

const releaseKinds = {
  ALBUM: 'album',
  EP: 'ep',
  SINGLE: 'single',
  OTHER: 'other',
} as const

function mapReleaseGroup({
  id,
  title,
  kind,
  firstReleaseYear,
  cover,
}: ApiReleaseGroup): MusicRelease {
  return {
    id,
    title,
    type: kind ? releaseKinds[kind] : 'other',
    year: firstReleaseYear ?? undefined,
    imageUrl: safeLink(cover?.imageUrl),
    sourceUrl: safeLink(cover?.sourceUrl),
  }
}

export async function listArtistReleases(
  id: string,
  cursor?: string
): Promise<CatalogPage<MusicRelease>> {
  const page = await getApiData<CatalogPage<ApiReleaseGroup>>(
    `artists/${numericId(id)}/release-groups`,
    mediaParams(cursor),
    300
  )
  return {
    items: page.items.map(mapReleaseGroup),
    nextCursor: page.nextCursor,
  }
}

export async function listReleaseTracks(
  id: string,
  editionId: string,
  cursor?: string
): Promise<CatalogPage<MusicTrack>> {
  const page = await getApiData<CatalogPage<ApiReleaseTrack>>(
    `artists/${numericId(id)}/releases/${numericId(editionId)}/tracks`,
    mediaParams(cursor),
    300
  )
  return {
    items: page.items.map((entry) => {
      const track = mapRecording(entry.recording)
      return {
        ...track,
        id: `${entry.mediumPosition}-${entry.trackPosition}-${track.id}`,
        title: entry.title || track.title,
        durationSeconds:
          entry.durationMs === null
            ? track.durationSeconds
            : Math.round(entry.durationMs / 1000),
        number: entry.displayNumber ?? undefined,
      }
    }),
    nextCursor: page.nextCursor,
  }
}

async function findReleaseGroup(artistId: string, groupId: string) {
  const params = new URLSearchParams({ limit: '100' })
  const cursors = new Set<string>()
  for (;;) {
    const { items, nextCursor } = await getApiData<
      CatalogPage<ApiReleaseGroup>
    >(`artists/${artistId}/release-groups`, params, 300)
    const group = items.find(({ id }) => id === groupId)
    if (group) return mapReleaseGroup(group)
    if (!nextCursor || cursors.has(nextCursor)) return
    cursors.add(nextCursor)
    params.set('cursor', nextCursor)
  }
}

export async function getCatalogRelease(
  id: string,
  groupId: string,
  includeGroup: boolean
): Promise<CatalogRelease | null> {
  const artistId = numericId(id)
  const params = new URLSearchParams({
    releaseGroupId: numericId(groupId),
    limit: '1',
  })
  const { items } = await getApiData<CatalogPage<ApiEdition>>(
    `artists/${artistId}/releases`,
    params,
    300
  )
  const edition = items[0]
  if (!edition) return null
  const [tracks, group] = await Promise.all([
    listReleaseTracks(artistId, edition.id),
    includeGroup
      ? findReleaseGroup(artistId, groupId).catch(() => undefined)
      : undefined,
  ])

  return {
    release: {
      id: groupId,
      title: edition.title,
      type: 'other',
      ...group,
      year: group?.year ?? edition.releaseYear ?? undefined,
    },
    editionId: edition.id,
    tracks,
  }
}

const artistDetail = cache((id: string) => {
  return getApiData<ApiArtistDetail>(
    `artists/${numericId(catalogArtistId(id))}`,
    undefined,
    300
  )
})

function mapArtistIdentity(entry: ApiArtistDetail) {
  const artist = mapArtist(entry)
  for (const image of entry.images) {
    const url = safeLink(image.uri)
    if (!url) continue
    artist.imageUrl = url
    artist.imageAttribution = imageAttribution(image.attribution)
    break
  }
  return {
    artist,
    foundedYear: entry.activeFromYear ?? undefined,
  }
}

export async function getCatalogArtistPreview(
  id: string
): Promise<CatalogArtistPreview> {
  const entry = await artistDetail(id)
  const tracks = await listArtistRecordings(entry.id).catch(() => null)
  return {
    ...mapArtistIdentity(entry),
    tracks: tracks?.items.slice(0, 3) ?? null,
  }
}

export async function getCatalogArtistIdentity(id: string) {
  try {
    return mapArtistIdentity(await artistDetail(id)).artist
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
}

export async function getCatalogProfile(
  id: string
): Promise<CatalogProfile | undefined> {
  try {
    const entry = await artistDetail(id)
    const [tracks, releases] = await Promise.allSettled([
      listArtistRecordings(entry.id),
      listArtistReleases(entry.id),
    ])
    return {
      ...mapArtistIdentity(entry),
      aliases: [
        ...new Set(
          entry.aliases
            .map(({ name }) => name)
            .filter((name) => name !== entry.name)
        ),
      ],
      members: entry.members,
      groups: entry.groups,
      tracks: tracks.status === 'fulfilled' ? tracks.value : null,
      releases: releases.status === 'fulfilled' ? releases.value : null,
    }
  } catch (error) {
    if (!isNotFound(error)) throw error
  }
}
