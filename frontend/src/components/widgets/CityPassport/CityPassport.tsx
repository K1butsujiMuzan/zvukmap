import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import {
  CommunityChart,
  CountBar,
} from '@/components/ui/CatalogCharts/CatalogCharts'
import { getCityPassport } from '@/services/music-catalog/get-city-passport'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'
import { analyticsUrl } from '@/utils/analytics-url'
import { artistCatalogUrl, artistProfileUrl } from '@/utils/artist-catalog-url'
import { formatCount, summarizeArtists } from '@/utils/catalog-metrics'
import { cityMapUrl, cityPassportUrl } from '@/utils/city-urls'
import { filterArtists } from '@/utils/filter-artists'
import { tourUrl } from '@/utils/tour-url'

import { ArtistCard } from '../Artists/ArtistCard'
import { MapIcon } from '../MusicMap/MapIcon'
import { CityCover } from './CityCover'

import styles from './CityPassport.module.scss'

const PREVIEW_SIZE = 4

type CityPageProps = {
  params: Promise<{ cityId: string }>
  searchParams: Promise<{ genre?: string | string[] }>
}

export function CityPassport(props: CityPageProps) {
  return (
    <Suspense
      fallback={
        <p className={styles.empty} role="status">
          Загружаем музыкальный паспорт…
        </p>
      }
    >
      <CityPassportContent {...props} />
    </Suspense>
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
  const { cityId } = await params
  const [city, query] = await Promise.all([
    getCityPassport(cityId),
    searchParams,
  ])
  if (!city) notFound()

  const { total, groups, solo, genres } = summarizeArtists(city.artists)
  const activeGenre = genres.find(
    ({ genre }) => genre.id === query.genre
  )?.genre
  const location = [
    city.regionName === city.name ? undefined : city.regionName,
    city.countryName,
  ]
    .filter(Boolean)
    .join(' · ')
  const filter = { cityId, genreId: activeGenre?.id }
  const localArtists = filterArtists(city.artists, filter)
  const stats = [
    { title: 'Исполнители', value: total, icon: 'artists' },
    { title: 'Музыкальные группы', value: groups, icon: 'music' },
    { title: 'Сольные исполнители', value: solo, icon: 'microphone' },
    { title: 'Музыкальные жанры', value: genres.length, icon: 'analytics' },
  ] as const

  return (
    <main className={styles.page}>
      <div className={styles.navigationLinks}>
        <Link className={styles.textLink} href={PAGES_CONFIG.CITIES}>
          ← Ко всем городам
        </Link>
        <Link
          className={styles.textLink}
          href={city.coordinates ? cityMapUrl(cityId) : PAGES_CONFIG.MAIN}
        >
          {city.coordinates ? 'Показать на карте' : 'Открыть карту'} →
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
          {(total > 0 || city.coordinates) && (
            <div className={styles.actions}>
              {total > 0 && (
                <>
                  <Link
                    className={styles.primary}
                    href={artistCatalogUrl({ cityId })}
                  >
                    <MapIcon name="artists" /> Все исполнители{' '}
                    <span aria-hidden="true">→</span>
                  </Link>
                  <Link
                    className={styles.secondary}
                    href={analyticsUrl({ ...filter, tab: 'comparison' })}
                  >
                    <MapIcon name="analytics" /> Сравнить территории
                  </Link>
                </>
              )}
              {city.coordinates && (
                <Link className={styles.secondary} href={tourUrl([cityId])}>
                  <MapIcon name="tours" />
                  Добавить в маршрут
                </Link>
              )}
            </div>
          )}
        </div>
      </header>

      <dl className={styles.stats}>
        {stats.map(({ title, value, icon }) => (
          <div key={title}>
            <MapIcon name={icon} />
            <dt>{title}</dt>
            <dd>{formatCount(value)}</dd>
          </div>
        ))}
      </dl>

      {total > 0 && (
        <div className={styles.insights}>
          <section className={styles.panel}>
            <header className={styles.sectionHeading}>
              <div>
                <h2>Музыкальные жанры</h2>
                <p className={styles.muted}>Исполнители по направлениям</p>
              </div>
              <Link
                className={styles.textLink}
                href={analyticsUrl({ ...filter, tab: 'genres' })}
              >
                Подробнее в аналитике →
              </Link>
            </header>
            {genres.length > 0 ? (
              <>
                <ul className={styles.genres}>
                  {genres.map(({ genre, count }) => {
                    const selected = genre.id === activeGenre?.id
                    return (
                      <li key={genre.id}>
                        <Link
                          className={styles.genre}
                          href={cityPassportUrl(
                            cityId,
                            selected ? undefined : genre.id
                          )}
                          scroll={false}
                          aria-current={selected ? 'true' : undefined}
                        >
                          <span>{genre.name}</span>
                          <CountBar value={count} max={genres[0].count} />
                          <strong>{formatCount(count)}</strong>
                        </Link>
                      </li>
                    )
                  })}
                </ul>
                <p className={styles.note}>
                  <MapIcon name="info" /> Исполнитель может относиться к
                  нескольким жанрам.
                </p>
              </>
            ) : (
              <p className={styles.muted}>
                Жанры исполнителей пока не указаны.
              </p>
            )}
          </section>
          <section className={styles.panel}>
            <header className={styles.sectionHeading}>
              <h2>Музыкальное сообщество</h2>
            </header>
            <CommunityChart groups={groups} solo={solo} />
          </section>
        </div>
      )}

      <section className={styles.artists}>
        <header className={styles.sectionHeading}>
          <h2>Исполнители города</h2>
          {localArtists.length > 0 && (
            <Link className={styles.textLink} href={artistCatalogUrl(filter)}>
              В каталог <span aria-hidden="true">→</span>
            </Link>
          )}
        </header>
        {activeGenre && (
          <div className={styles.activeGenre}>
            <span>Жанр · {activeGenre.name}</span>
            <Link
              className={styles.textLink}
              href={cityPassportUrl(cityId)}
              scroll={false}
            >
              Сбросить жанр
            </Link>
          </div>
        )}
        {localArtists.length ? (
          <ul className={styles.artistList}>
            {localArtists.slice(0, PREVIEW_SIZE).map((artist) => (
              <li key={artist.id}>
                <ArtistCard
                  artist={artist}
                  href={artistProfileUrl(artist.id, filter)}
                  compact
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.empty}>
            В каталоге пока нет исполнителей из этого города.
          </p>
        )}
      </section>

      {city.artists.some(({ isDemo }) => isDemo) && (
        <p className={styles.note}>
          <MapIcon name="info" /> Каталог содержит демонстрационные данные
        </p>
      )}
    </main>
  )
}
