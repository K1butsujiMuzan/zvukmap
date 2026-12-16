import Link from 'next/link'
import { useRef, useState } from 'react'

import { getArtistPreview } from '@/services/music-catalog/live-catalog-client'
import { catalogGenreId } from '@/shared/constants/catalog-ids'
import type { CatalogArtist } from '@/shared/types/live-catalog'
import type { MapPlace } from '@/shared/types/map-place'
import type { ArtistFilters, MusicGenre } from '@/shared/types/music-catalog'
import { analyticsUrl } from '@/utils/analytics-url'
import { artistCatalogUrl } from '@/utils/artist-catalog-url'
import { cityPassportUrl } from '@/utils/city-urls'
import { tourUrl } from '@/utils/tour-url'

import { ArtistPreview } from './ArtistPreview/ArtistPreview'
import { MapIcon } from './MapIcon'
import { PlaceArtistResults } from './PlaceArtistResults'
import { PlaceOverview } from './PlaceOverview'
import { RegionOverview } from './RegionOverview/RegionOverview'

import styles from './MusicMap.module.scss'

const placeKinds = {
  city: 'Музыкальный обзор города',
  region: 'Музыкальный обзор региона',
  country: 'Страна',
}

export function PlaceResults({
  place,
  activeGenre,
  initialGenre,
  filters,
  onClose,
  onSelectCity,
}: {
  place: MapPlace
  activeGenre?: MusicGenre
  initialGenre?: MusicGenre | null
  filters: ArtistFilters
  onClose: () => void
  onSelectCity: (
    city: Extract<MapPlace, { kind: 'city' }>,
    genre?: MusicGenre | null
  ) => void
}) {
  const [genreChoice, setGenreChoice] = useState(initialGenre)
  const [selectedArtist, setSelectedArtist] = useState<CatalogArtist>()
  const panel = useRef<HTMLElement>(null)
  const inheritedGenre = activeGenre && {
    ...activeGenre,
    id: catalogGenreId(activeGenre.id) ?? activeGenre.id,
  }
  const genre =
    genreChoice === undefined ? inheritedGenre : (genreChoice ?? undefined)
  const genreId =
    genreChoice === null
      ? undefined
      : (genre?.id ?? catalogGenreId(filters.genreId))
  const placeFilters = {
    ...filters,
    genreId,
    countryCode: place.countryCode,
    regionId: place.kind === 'region' ? place.id : undefined,
    cityId: place.kind === 'city' ? place.id : undefined,
  }
  const catalogUrl = artistCatalogUrl(placeFilters)
  const comparisonHref =
    place.kind !== 'country' &&
    analyticsUrl({
      tab: 'comparison',
      genreId: filters.genreId,
      kind: filters.kind,
      cityId: placeFilters.cityId,
      regionId: placeFilters.regionId,
    })

  function chooseGenre(next: MusicGenre) {
    setGenreChoice(genreId === next.id ? null : next)
  }

  function backToArtists() {
    setSelectedArtist(undefined)
    requestAnimationFrame(() => panel.current?.focus({ preventScroll: true }))
  }

  return (
    <>
      <aside
        ref={panel}
        className={styles.results}
        aria-label="Исполнители выбранного места"
        hidden={Boolean(selectedArtist)}
        tabIndex={-1}
      >
        <header className={styles.resultsHeader}>
          <div>
            <p className={styles.placeKind}>{placeKinds[place.kind]}</p>
            <h1 className={styles.placeName}>{place.name}</h1>
          </div>
          <button
            type="button"
            className={styles.close}
            aria-label="Закрыть список исполнителей"
            onClick={onClose}
          >
            <MapIcon name="close" />
          </button>
        </header>

        {place.kind === 'city' && (
          <div className={styles.placeLinks}>
            <Link
              className={styles.catalogLink}
              href={cityPassportUrl(place.id, filters.genreId)}
            >
              Открыть музыкальный паспорт →
            </Link>
            <Link className={styles.catalogLink} href={tourUrl([place.id])}>
              Добавить в маршрут →
            </Link>
          </div>
        )}
        {place.kind !== 'country' && (
          <PlaceOverview
            kind={place.kind}
            id={place.id}
            activeGenre={genre}
            onSelectGenre={chooseGenre}
            onClearGenre={() => setGenreChoice(null)}
          />
        )}
        {place.kind === 'region' && (
          <RegionOverview
            key={genreId ?? ''}
            id={place.id}
            genreId={genreId}
            onSelectCity={(city) => onSelectCity(city, genreChoice)}
          />
        )}
        <div className={styles.resultsSectionHeading}>
          <h2 className={styles.resultsTitle}>
            {genre ? `Исполнители · ${genre.name}` : 'Исполнители'}
          </h2>
          <Link className={styles.catalogLink} href={catalogUrl}>
            Все в каталоге →
          </Link>
        </div>
        <PlaceArtistResults
          key={catalogUrl}
          filters={placeFilters}
          showCity={place.kind !== 'city'}
          onSelect={place.kind === 'country' ? undefined : setSelectedArtist}
        />
        {comparisonHref && (
          <Link className={styles.catalogLink} href={comparisonHref}>
            Сравнить территории →
          </Link>
        )}
      </aside>
      {selectedArtist && (
        <ArtistPreview
          key={selectedArtist.id}
          artist={selectedArtist}
          filters={placeFilters}
          loadProfile={getArtistPreview}
          backLabel="К списку исполнителей"
          onBack={backToArtists}
          onClose={onClose}
          onShowCity={(city) => {
            setSelectedArtist(undefined)
            onSelectCity(city, genreChoice)
          }}
          onSelectGenre={(next) => {
            chooseGenre(next)
            backToArtists()
          }}
        />
      )}
    </>
  )
}
