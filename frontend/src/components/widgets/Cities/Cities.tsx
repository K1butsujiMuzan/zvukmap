import { Suspense } from 'react'

import { Skeleton, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { getCatalogCities } from '@/services/music-catalog/get-catalog-cities'

import { CitiesDirectory } from './CitiesDirectory'
import styles from './Cities.module.scss'

export function Cities() {
  return (
    <Suspense fallback={<CitiesSkeleton />}>
      <CitiesData />
    </Suspense>
  )
}

async function CitiesData() {
  const { cities, hasDemo } = await getCatalogCities()

  return <CitiesDirectory cities={cities} hasDemo={hasDemo} />
}

function CitiesSkeleton() {
  return (
    <SkeletonStatus
      className={styles.page}
      label="Загружаем музыкальные города…"
    >
      <div className={styles.header}>
        <Skeleton width="min(360px, 78%)" height={42} />
        <Skeleton width={132} height={38} />
      </div>
      <div className={styles.toolbar}>
        <Skeleton className={styles.search} height={43} />
        <Skeleton height={43} />
        <Skeleton height={43} />
      </div>
      <div className={styles.grid}>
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
      </div>
    </SkeletonStatus>
  )
}
