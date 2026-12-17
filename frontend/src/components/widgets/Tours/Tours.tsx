import { Suspense } from 'react'

import { TourBuilder } from './TourBuilder'
import { TourFrame, TourPending } from './TourFrame'

export function Tours() {
  return (
    <Suspense
      fallback={
        <TourFrame mapPending>
          <TourPending />
        </TourFrame>
      }
    >
      <TourBuilder />
    </Suspense>
  )
}
