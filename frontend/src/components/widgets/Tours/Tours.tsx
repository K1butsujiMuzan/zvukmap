import { Suspense } from 'react'

import { getMusicCatalog } from '@/services/music-catalog/get-music-catalog'

import { TourBuilder } from './TourBuilder'

export async function Tours() {
  const catalog = await getMusicCatalog()

  return (
    <Suspense
      fallback={<p role="status">Загружаем гастрольный конструктор…</p>}
    >
      <TourBuilder catalog={catalog} />
    </Suspense>
  )
}
