import { Suspense } from 'react'

import { getMusicCatalog } from '@/services/music-catalog/get-music-catalog'

import { TourBuilder } from './TourBuilder'
import { TourFrame, TourPending } from './TourFrame'

async function TourData() {
  const catalog = await getMusicCatalog()
  return <TourBuilder catalog={catalog} />
}

export function Tours() {
  return (
    <Suspense
      fallback={
        <TourFrame mapPending>
          <TourPending />
        </TourFrame>
      }
    >
      <TourData />
    </Suspense>
  )
}
