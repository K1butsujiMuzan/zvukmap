import { apiUrl } from '@/services/api-url'
import { catalogArtistId, catalogGenreId } from '@/shared/constants/catalog-ids'
import type {
  CatalogArtist,
  CatalogArtistPreview,
  CatalogFilterOptions,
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
  genres: CatalogOption[]
  geography: RelatedArea[]
}

type ApiLink = {
  uri: string
  label: string | null
  kind: 'OFFICIAL_SITE' | 'SOCIAL' | 'MUSIC_LINK' | 'CONTACT'
}

type ApiArtistDetail = ApiArtist & {
  aliases: { name: string }[]
  activeFromYear: number | null
  images: { uri: string }[]
  members: CatalogOption[]
  groups: CatalogOption[]
  links: ApiLink[]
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
  revalidate?: number
) {
  const url = apiUrl(`/api/${path}`)
  url.search = params.toString()
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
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

  return {
    id: entry.id,
    name: entry.name,
    kind:
      entry.kind === 'GROUP'
        ? 'group'
        : entry.kind === 'PERSON'
          ? 'solo'
          : undefined,
    genres: entry.genres,
    imageUrl: safeLink(entry.imageUrl),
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
    sort: 'name',
  })
  const genreId = catalogGenreId(filters.genreId)
  if (genreId) params.set('genreIds', genreId)
  if (filters.countryCode) params.set('countryCode', filters.countryCode)
  if (filters.regionId) params.set('regionId', filters.regionId)
  if (filters.cityId) params.set('cityId', filters.cityId)
  if (filters.kind)
    params.set('artistKinds', filters.kind === 'group' ? 'GROUP' : 'PERSON')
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
  params = new URLSearchParams()
) {
  const results: Item[] = []
  const cursors = new Set<string>()
  params.set('limit', String(DIRECTORY_PAGE_SIZE))
  for (;;) {
    const { items, nextCursor } = await getApiData<CatalogPage<Item>>(
      path,
      params,
      3600
    )
    results.push(...items)
    if (!nextCursor) return results
    if (cursors.has(nextCursor)) throw new CatalogApiError(502)
    cursors.add(nextCursor)
    params.set('cursor', nextCursor)
  }
}

function byOptionName(a: CatalogOption, b: CatalogOption) {
  return a.name.localeCompare(b.name, 'ru')
}

function toOptions(items: CatalogOption[]) {
  return items.map(({ id, name }) => ({ id, name })).sort(byOptionName)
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
    items: page.items.map(({ id, title, kind, firstReleaseYear }) => ({
      id,
      title,
      type: kind ? releaseKinds[kind] : 'other',
      year: firstReleaseYear ?? undefined,
    })),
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

export async function getCatalogRelease(
  id: string,
  groupId: string
): Promise<CatalogRelease | null> {
  const params = new URLSearchParams({
    releaseGroupId: numericId(groupId),
    limit: '1',
  })
  const { items } = await getApiData<CatalogPage<ApiEdition>>(
    `artists/${numericId(id)}/releases`,
    params,
    300
  )
  const edition = items[0]
  if (!edition) return null

  return {
    release: {
      id: groupId,
      title: edition.title,
      type: 'other',
      year: edition.releaseYear ?? undefined,
    },
    editionId: edition.id,
    tracks: await listReleaseTracks(id, edition.id),
  }
}

function artistDetail(id: string) {
  return getApiData<ApiArtistDetail>(
    `artists/${numericId(catalogArtistId(id))}`,
    undefined,
    300
  )
}

function mapArtistIdentity(entry: ApiArtistDetail) {
  const musicLinks = linksOfType(entry.links, 'MUSIC_LINK')
  return {
    artist: {
      ...mapArtist(entry),
      imageUrl: entry.images.map(({ uri }) => safeLink(uri)).find(Boolean),
      listenUrl: musicLinks[0]?.url,
      listenLabel: musicLinks[0]?.label,
      musicLinks,
      profileUrl: linksOfType(entry.links, 'OFFICIAL_SITE')[0]?.url,
      socialLinks: linksOfType(entry.links, 'SOCIAL'),
      professionalContacts: linksOfType(entry.links, 'CONTACT'),
    },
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
