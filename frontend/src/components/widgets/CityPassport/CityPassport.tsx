import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { Suspense } from 'react'

import {
  CommunityChart,
  CountBar,
} from '@/components/ui/CatalogCharts/CatalogCharts'
import {
  Skeleton,
  SkeletonRows,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'
import { getCityPassport } from '@/services/music-catalog/get-city-passport'
import {
  findCatalogGenre,
  listCatalogArtists,
} from '@/services/music-catalog/live-catalog-api'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'
import { catalogGenreId } from '@/shared/constants/catalog-ids'
import type { ArtistFilters, MusicGenre } from '@/shared/types/music-catalog'
import { analyticsUrl } from '@/utils/analytics-url'
import { artistCatalogUrl, artistProfileUrl } from '@/utils/artist-catalog-url'
import { formatCount } from '@/utils/catalog-metrics'
import { cityMapUrl, cityPassportUrl } from '@/utils/city-urls'
import { tourUrl } from '@/utils/tour-url'

import { ArtistCard } from '../Artists/ArtistCard'
import { ArtistCardsSkeleton } from '../Artists/ArtistCardsSkeleton'
import { MapIcon } from '../MusicMap/MapIcon'
import { CityCover } from './CityCover'
import { CityArtistsError } from './CityPassportError'

import styles from './CityPassport.module.scss'

const ARTIST_PREVIEW_SIZE = 4
const GENRE_PREVIEW_SIZE = 6

type CityPageProps = {
  params: Promise<{ cityId: string }>
  searchParams: Promise<{ genre?: string | string[] }>
}

export function CityPassport(props: CityPageProps) {
  return (
    <Suspense fallback={<CityPassportSkeleton />}>
      <CityPassportContent {...props} />
    </Suspense>
  )
}

function CityPassportSkeleton() {
  return (
    <SkeletonStatus
      className={styles.page}
      label="Загружаем музыкальный паспорт…"
    >
      <div className={styles.navigationLinks}>
        <Skeleton width={112} height={16} />
        <Skeleton width={127} height={16} />
      </div>
      <div className={styles.hero}>
        <Skeleton className={styles.cover} height="auto" />
        <div className={styles.intro}>
          <Skeleton width={190} height={15} />
          <Skeleton width="68%" height="clamp(34px, 4.65vw, 64px)" />
          <Skeleton width="46%" height={19} />
          <div className={styles.actions}>
            <Skeleton width={160} height={41} />
            <Skeleton width={170} height={41} />
          </div>
        </div>
      </div>
      <div className={styles.stats}>
        {[0, 1, 2, 3].map((item) => (
          <Skeleton height={76} key={item} />
        ))}
      </div>
      <div className={styles.insights}>
        <div className={styles.panel}>
          <SkeletonRows count={5} height={25} />
        </div>
        <div className={styles.panel}>
          <Skeleton width={120} height={120} shape="circle" />
        </div>
      </div>
    </SkeletonStatus>
  )
}

export function CityNotFound() {
  return (
    <main className={styles.page}>
      <Link href={PAGES_CONFIG.CITIES} className={styles.textLink}>
        ← Ко всем городам
      </Link>
      <h1 className={styles.cityName}>Город не найден</h1>
    </main>
  )
}

async function CityPassportContent({ params, searchParams }: CityPageProps) {
  const [{ cityId }, query] = await Promise.all([params, searchParams])
  await connection()
  const city = await getCityPassport(cityId)
  if (!city) notFound()

  const { artistCount, artistTypes, genres: genreStats } = city.stats
  const genres = genreStats?.items ?? []
  const genreId =
    typeof query.genre === 'string' && query.genre.length <= 512
      ? catalogGenreId(query.genre.trim())
      : undefined
  const activeGenre =
    genreId &&
    (genres.find(({ genre }) => genre.id === genreId)?.genre ??
      (await findCatalogGenre(genreId).catch(() => undefined)))
  const location = [
    city.regionName === city.name ? undefined : city.regionName,
    city.countryName,
  ]
    .filter(Boolean)
    .join(' · ')
  const cityFilter = { cityId: city.id, countryCode: city.countryCode }
  const filter = { ...cityFilter, genreId }
  const stats = [
    { title: 'Исполнители', value: artistCount, icon: 'artists' },
    { title: 'Музыкальные группы', value: artistTypes?.group, icon: 'music' },
    {
      title: 'Сольные исполнители',
      value: artistTypes?.person,
      icon: 'microphone',
    },
    {
      title: 'Музыкальные жанры',
      value: genreStats?.distinctGenreCount,
      icon: 'analytics',
    },
  ] as const

  return (
    <main className={styles.page}>
      <div className={styles.navigationLinks}>
        <Link className={styles.textLink} href={PAGES_CONFIG.CITIES}>
          ← Ко всем городам
        </Link>
        <Link
          className={styles.textLink}
          href={city.isOnMap ? cityMapUrl(city.id) : PAGES_CONFIG.MAIN}
        >
          {city.isOnMap ? 'Показать на карте' : 'Открыть карту'} →
        </Link>
      </div>

      <header className={styles.hero}>
        <CityCover city={city} />
        <div className={styles.intro}>
          <div>
            <p className={styles.muted}>Музыкальный паспорт города</p>
            <h1 className={styles.cityName}>{city.name}</h1>
            {location && (
              <p className={styles.location}>
                <MapIcon name="location" />
                {location}
              </p>
            )}
          </div>
          <div className={styles.actions}>
            <Link
              className={styles.primary}
              href={artistCatalogUrl(cityFilter)}
            >
              <MapIcon name="artists" /> Все исполнители{' '}
              <span aria-hidden="true">→</span>
            </Link>
            <Link
              className={styles.secondary}
              href={analyticsUrl({ cityId: city.id, tab: 'comparison' })}
            >
              <MapIcon name="analytics" /> Сравнить территории
            </Link>
            {city.isOnMap && (
              <Link className={styles.secondary} href={tourUrl([city.id])}>
                <MapIcon name="tours" />
                Добавить в маршрут
              </Link>
            )}
          </div>
        </div>
      </header>

      <dl className={styles.stats}>
        {stats.map(({ title, value, icon }) => (
          <div key={title}>
            <MapIcon name={icon} />
            <dt>{title}</dt>
            <dd>
              {typeof value === 'number' ? (
                formatCount(value)
              ) : (
                <span aria-label="Данные недоступны">—</span>
              )}
            </dd>
          </div>
        ))}
      </dl>

      <div className={styles.insights}>
        <section className={styles.panel}>
          <header className={styles.sectionHeading}>
            <div>
              <h2>Музыкальные жанры</h2>
              <p className={styles.muted}>Исполнители по направлениям</p>
            </div>
            <Link
              className={styles.textLink}
              href={analyticsUrl({ cityId: city.id, tab: 'genres' })}
            >
              Подробнее в аналитике →
            </Link>
          </header>
          {genres.length > 0 ? (
            <>
              <CityGenreList
                cityId={city.id}
                activeId={genreId}
                rows={genres.slice(0, GENRE_PREVIEW_SIZE)}
                max={genres[0].count}
              />
              {genres.length > GENRE_PREVIEW_SIZE && (
                <details
                  className={styles.moreGenres}
                  open={genres
                    .slice(GENRE_PREVIEW_SIZE)
                    .some(({ genre }) => genre.id === genreId)}
                >
                  <summary className={styles.textLink}>Ещё жанры</summary>
                  <CityGenreList
                    cityId={city.id}
                    activeId={genreId}
                    rows={genres.slice(GENRE_PREVIEW_SIZE)}
                    max={genres[0].count}
                  />
                </details>
              )}
              <p className={styles.note}>
                <MapIcon name="info" /> Исполнитель может относиться к
                нескольким жанрам.
              </p>
            </>
          ) : (
            <p className={styles.muted}>
              {genreStats
                ? 'Жанры исполнителей пока не указаны.'
                : 'Статистика по жанрам пока недоступна.'}
            </p>
          )}
        </section>
        <section className={styles.panel}>
          <header className={styles.sectionHeading}>
            <h2>Музыкальное сообщество</h2>
          </header>
          {artistTypes ? (
            <CommunityChart
              groups={artistTypes.group}
              solo={artistTypes.person}
              unknown={artistTypes.unknown}
            />
          ) : (
            <p className={styles.muted}>
              Статистика по типам исполнителей пока недоступна.
            </p>
          )}
        </section>
      </div>

      <section className={styles.artists}>
        <header className={styles.sectionHeading}>
          <h2>Исполнители города</h2>
          <Link className={styles.textLink} href={artistCatalogUrl(filter)}>
            В каталог <span aria-hidden="true">→</span>
          </Link>
        </header>
        {genreId && (
          <div className={styles.activeGenre}>
            <span>
              {activeGenre ? `Жанр · ${activeGenre.name}` : 'Фильтр по жанру'}
            </span>
            <Link
              className={styles.textLink}
              href={cityPassportUrl(city.id)}
              scroll={false}
            >
              Сбросить жанр
            </Link>
          </div>
        )}
        <Suspense
          key={artistCatalogUrl(filter)}
          fallback={
            <ArtistCardsSkeleton className={styles.artistList} compact />
          }
        >
          <CityPassportArtists filters={filter} />
        </Suspense>
      </section>
    </main>
  )
}

async function CityPassportArtists({ filters }: { filters: ArtistFilters }) {
  const page = await listCatalogArtists(filters, '').catch(() => undefined)
  if (!page) return <CityArtistsError />
  if (!page.items.length) {
    return (
      <p className={styles.empty}>
        {filters.genreId
          ? 'По этому жанру исполнителей в городе пока нет.'
          : 'В каталоге пока нет исполнителей из этого города.'}
      </p>
    )
  }

  return (
    <ul className={styles.artistList}>
      {page.items.slice(0, ARTIST_PREVIEW_SIZE).map((artist) => (
        <li key={artist.id}>
          <ArtistCard
            artist={artist}
            href={artistProfileUrl(artist.id, filters)}
            compact
          />
        </li>
      ))}
    </ul>
  )
}

function CityGenreList({
  cityId,
  activeId,
  rows,
  max,
}: {
  cityId: string
  activeId?: string
  rows: { genre: MusicGenre; count: number }[]
  max: number
}) {
  return (
    <ul className={styles.genres}>
      {rows.map(({ genre, count }) => {
        const selected = genre.id === activeId
        return (
          <li key={genre.id}>
            <Link
              className={styles.genre}
              href={cityPassportUrl(cityId, selected ? undefined : genre.id)}
              scroll={false}
              aria-current={selected ? 'true' : undefined}
            >
              <span>{genre.name}</span>
              <CountBar value={count} max={max} />
              <strong>{formatCount(count)}</strong>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
