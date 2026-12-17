'use client'

import Link from 'next/link'
import { useState } from 'react'

import { CityPhoto, getCityPhoto } from '@/components/ui/CityPhoto/CityPhoto'
import { Select } from '@/components/ui/Select/Select'
import { Skeleton, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'
import type { CatalogCitySummary } from '@/shared/types/live-catalog'
import { artistCatalogUrl } from '@/utils/artist-catalog-url'
import { formatCount } from '@/utils/catalog-metrics'
import { cityMapUrl, cityPassportUrl } from '@/utils/city-urls'
import { normalizeSearch } from '@/utils/normalize-search'

import { MapIcon } from '../MusicMap/MapIcon'
import { useCityDirectory } from './useCityDirectory'

import styles from './Cities.module.scss'

const PAGE_SIZE = 12
const sortOptions = [
  { id: 'artists', name: 'По числу исполнителей' },
  { id: 'name', name: 'По названию' },
] as const
type CitySort = (typeof sortOptions)[number]['id']
const nameOrder = new Intl.Collator('ru', { numeric: true })

export function CitiesDirectory() {
  const { cities, status, retry } = useCityDirectory()
  const loading = status === 'loading'
  const [query, setQuery] = useState('')
  const [country, setCountry] = useState<string>()
  const [sort, setSort] = useState<CitySort>('artists')
  const [limit, setLimit] = useState(PAGE_SIZE)
  const countries = [
    ...new Map(
      cities.flatMap(({ countryCode, countryName }) =>
        countryCode && countryName ? [[countryCode, countryName] as const] : []
      )
    ),
  ]
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => nameOrder.compare(a.name, b.name))
  const terms = normalizeSearch(query).split(' ').filter(Boolean)
  const results = cities.filter((city) => {
    if (country && city.countryCode !== country) return false
    const text = normalizeSearch(
      [city.name, city.regionName, city.countryName].filter(Boolean).join(' ')
    )
    return terms.every((term) => text.includes(term))
  })
  results.sort(
    (a, b) =>
      (sort === 'artists' ? b.artistCount - a.artistCount : 0) ||
      nameOrder.compare(a.name, b.name)
  )

  return (
    <main className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Музыкальные города</h1>
          <p>Города, чьи исполнители представлены в каталоге ZvukMap.</p>
        </div>
        <Link className={styles.secondary} href={PAGES_CONFIG.MAIN}>
          <MapIcon name="map" />
          Открыть карту
        </Link>
      </header>

      <div className={styles.toolbar}>
        <label className={styles.search}>
          <span className="visually-hidden">Поиск города</span>
          <MapIcon name="search" />
          <input
            type="search"
            value={query}
            placeholder="Найти город, регион или страну"
            onChange={(event) => {
              setQuery(event.target.value)
              setLimit(PAGE_SIZE)
            }}
          />
        </label>
        <Select
          label="Страна"
          loading={loading && !countries.length}
          value={country}
          options={[{ id: undefined, name: 'Все страны' }, ...countries]}
          onChange={(id) => {
            setCountry(id)
            setLimit(PAGE_SIZE)
          }}
        />
        <Select
          label="Сортировка городов"
          value={sort}
          options={sortOptions}
          onChange={(id) => {
            setSort(id)
            setLimit(PAGE_SIZE)
          }}
        />
      </div>

      <div className={styles.resultsHeader}>
        <p role="status">
          {status === 'ready'
            ? 'Городов в списке'
            : 'Найдено среди загруженных'}{' '}
          — <strong>{formatCount(results.length)}</strong>
        </p>
        {loading && results.length > 0 && (
          <SkeletonStatus label="Загружаем остальные города…">
            <Skeleton width={108} height={13} shape="pill" />
          </SkeletonStatus>
        )}
        {(query || country) && (
          <button
            className={styles.reset}
            type="button"
            onClick={() => {
              setQuery('')
              setCountry(undefined)
              setLimit(PAGE_SIZE)
            }}
          >
            Сбросить поиск и фильтр
          </button>
        )}
      </div>

      {results.length ? (
        <ul className={styles.grid} aria-label="Города каталога">
          {results.slice(0, limit).map((city) => (
            <li key={city.id}>
              <CityCard city={city} />
            </li>
          ))}
        </ul>
      ) : loading ? (
        <CityCardsSkeleton />
      ) : status === 'ready' ? (
        <p className={styles.empty}>
          {cities.length
            ? 'По этим условиям города не найдены.'
            : 'В музыкальном каталоге пока нет городов.'}
        </p>
      ) : null}

      {results.length > limit && (
        <button
          className={`${styles.secondary} ${styles.more}`}
          type="button"
          onClick={() => setLimit((count) => count + PAGE_SIZE)}
        >
          Показать ещё города
        </button>
      )}
      {status === 'error' && (
        <div className={styles.empty}>
          <p role="status">
            {cities.length
              ? 'Не удалось загрузить остальные города.'
              : 'Не удалось загрузить каталог городов.'}
          </p>
          <button type="button" className={styles.secondary} onClick={retry}>
            Повторить
          </button>
        </div>
      )}
    </main>
  )
}

function CityCardsSkeleton() {
  return (
    <SkeletonStatus
      className={styles.grid}
      label="Загружаем музыкальные города…"
    >
      {[0, 1, 2, 3, 4, 5].map((item) => (
        <div className={styles.card} key={item} aria-hidden="true">
          <Skeleton className={styles.cover} height="auto" />
          <div className={styles.cardBody}>
            <Skeleton width="65%" height={24} />
            <Skeleton width="82%" height={17} />
            <Skeleton width="51%" height={31} />
          </div>
        </div>
      ))}
    </SkeletonStatus>
  )
}

function CityCard({ city }: { city: CatalogCitySummary }) {
  const photo = getCityPhoto(city.id)
  const location = [
    city.regionName !== city.name ? city.regionName : undefined,
    city.countryName,
  ]
    .filter(Boolean)
    .join(' · ')

  return (
    <article className={styles.card}>
      {photo ? (
        <CityPhoto
          photo={photo}
          className={styles.cover}
          sizes="(max-width: 580px) 100vw, (max-width: 940px) 50vw, 33vw"
        />
      ) : (
        <div className={styles.cover} aria-hidden="true">
          <MapIcon name="cities" />
        </div>
      )}
      <div className={styles.cardBody}>
        <div>
          <h2>
            <Link href={cityPassportUrl(city.id)}>{city.name}</Link>
          </h2>
          {location && (
            <p className={styles.location}>
              <MapIcon name="location" />
              {location}
            </p>
          )}
        </div>
        <div className={styles.cardLinks}>
          <Link
            className={styles.artistLink}
            href={artistCatalogUrl({
              cityId: city.id,
              countryCode: city.countryCode,
            })}
            aria-label={`Исполнители города ${city.name} — ${formatCount(city.artistCount)}`}
          >
            <MapIcon name="artists" />
            Исполнители <strong>{formatCount(city.artistCount)}</strong>
          </Link>
          {city.onMap && (
            <Link
              className={styles.textLink}
              href={cityMapUrl(city.id)}
              aria-label={`Город ${city.name} на карте`}
            >
              На карте →
            </Link>
          )}
        </div>
      </div>
    </article>
  )
}
