import Link from 'next/link'
import { useCallback, useEffect } from 'react'

import { SkeletonRows, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { useCatalogPages } from '@/hooks/useCatalogPages'
import { getTourPartners } from '@/services/music-catalog/live-catalog-client'
import { ARTIST_KIND_LABELS } from '@/shared/constants/artist-filters'
import type { ArtistFilters } from '@/shared/types/music-catalog'
import type { TourPartner } from '@/shared/types/tours'
import { artistProfileUrl } from '@/utils/artist-catalog-url'
import { formatCount } from '@/utils/catalog-metrics'

import { ArtistArtwork } from '../Artists/ArtistArtwork'
import { MapIcon } from '../MusicMap/MapIcon'
import type { TourCity } from './tour-geography'

import styles from './Tours.module.scss'

export function TourPartners({
  route,
  eligible,
  query,
  request,
  waiting,
  filters,
  onQueryChange,
  onShowRoute,
  onCount,
}: {
  route: readonly TourCity[]
  eligible: readonly TourCity[]
  query: string
  request: string
  waiting: boolean
  filters: ArtistFilters
  onQueryChange: (query: string) => void
  onShowRoute: () => void
  onCount: (cityId: string, count: number) => void
}) {
  return (
    <div className={styles.partners}>
      <div className={styles.heading}>
        <h2>Потенциальные партнёры</h2>
        <button
          type="button"
          className={styles.textButton}
          onClick={onShowRoute}
        >
          Изменить маршрут →
        </button>
      </div>
      {route.length > 0 ? (
        <>
          <label className={styles.search}>
            <span className="visually-hidden">
              Найти исполнителя в маршруте
            </span>
            <MapIcon name="search" />
            <input
              type="search"
              value={query}
              maxLength={128}
              placeholder="Найти исполнителя"
              onChange={(event) => onQueryChange(event.target.value)}
            />
          </label>
          {waiting ? (
            <SkeletonStatus label="Ищем партнёров…">
              <SkeletonRows height={43} />
            </SkeletonStatus>
          ) : eligible.length ? (
            <div className={styles.partnerGroups}>
              {eligible.map((city, index) => (
                <CityPartners
                  key={JSON.stringify([city.id, request])}
                  city={city}
                  order={route.indexOf(city) + 1}
                  first={index === 0}
                  request={request}
                  filters={filters}
                  onCount={onCount}
                />
              ))}
            </div>
          ) : (
            <p className={styles.empty}>
              По фильтрам не найдено городов в маршруте.
            </p>
          )}
        </>
      ) : (
        <p className={styles.empty}>
          Добавьте в маршрут хотя бы один город, чтобы найти местных
          исполнителей.
        </p>
      )}
    </div>
  )
}

function CityPartners({
  city,
  order,
  first,
  request,
  filters,
  onCount,
}: {
  city: TourCity
  order: number
  first: boolean
  request: string
  filters: ArtistFilters
  onCount: (cityId: string, count: number) => void
}) {
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      getTourPartners(city.id, request, cursor, signal),
    [city.id, request]
  )
  const { page, loading, hasError, loadMore } = useCatalogPages(load)
  const loaded = page?.items.length
  useEffect(() => {
    if (loaded !== undefined) onCount(city.id, loaded)
  }, [city.id, loaded, onCount])

  return (
    <details className={styles.partnerGroup} open={first}>
      <summary>
        <span className={styles.sequence} aria-hidden="true">
          {order}
        </span>
        <strong>{city.name}</strong>
        <span className={styles.muted}>
          {loaded !== undefined
            ? `Показано · ${formatCount(loaded)}`
            : hasError
              ? 'Ошибка'
              : 'Загрузка…'}
        </span>
      </summary>
      {page && page.items.length > 0 && (
        <ul>
          {page.items.map((artist) => (
            <li key={artist.id}>
              <PartnerCard artist={artist} cityId={city.id} filters={filters} />
            </li>
          ))}
        </ul>
      )}
      {loading && (
        <SkeletonStatus
          className={styles.partnerStatus}
          label={`Загружаем партнёров · ${city.name}`}
        >
          <SkeletonRows count={2} height={59} />
        </SkeletonStatus>
      )}
      {hasError ? (
        <div className={styles.partnerStatus} role="status">
          <p>Не удалось загрузить партнёров.</p>
          <button
            type="button"
            className={styles.textButton}
            onClick={loadMore}
          >
            Повторить
          </button>
        </div>
      ) : (
        !loading &&
        page &&
        (!page.items.length || page.nextCursor) && (
          <div className={styles.partnerStatus}>
            {!page.items.length && (
              <p className={styles.muted} role="status">
                {page.nextCursor
                  ? 'Среди загруженных исполнителей совпадений пока нет.'
                  : 'В этом городе нет исполнителей по этим условиям.'}
              </p>
            )}
            {page.nextCursor && (
              <button
                type="button"
                className={styles.secondary}
                onClick={loadMore}
              >
                Показать ещё
              </button>
            )}
          </div>
        )
      )}
    </details>
  )
}

function PartnerCard({
  artist,
  cityId,
  filters,
}: {
  artist: TourPartner
  cityId: string
  filters: ArtistFilters
}) {
  const contact = artist.professionalContacts?.[0]
  return (
    <article className={styles.partnerCard}>
      <ArtistArtwork className={styles.partnerArt} imageUrl={artist.imageUrl} />
      <div className={styles.partnerInfo}>
        <h3>{artist.name}</h3>
        <p className={styles.muted}>
          {artist.kind ? ARTIST_KIND_LABELS[artist.kind] : 'Исполнитель'}
          {artist.cityMatch === 'additional' && ' · Связан с городом'}
        </p>
        {artist.genres.length > 0 && (
          <ul className={styles.genres} aria-label="Жанры">
            {artist.genres.map(({ id, name }) => (
              <li key={id}>{name}</li>
            ))}
          </ul>
        )}
        <div className={styles.partnerLinks}>
          <Link
            className={styles.textLink}
            href={artistProfileUrl(artist.id, { ...filters, cityId })}
          >
            Профиль →
          </Link>
          {artist.listenUrl && (
            <a
              className={styles.textLink}
              href={artist.listenUrl}
              target="_blank"
              rel="noreferrer"
            >
              Слушать ↗
            </a>
          )}
          {contact && (
            <a
              className={styles.textLink}
              href={contact.url}
              target="_blank"
              rel="noreferrer"
            >
              Связаться ↗
            </a>
          )}
        </div>
      </div>
    </article>
  )
}
