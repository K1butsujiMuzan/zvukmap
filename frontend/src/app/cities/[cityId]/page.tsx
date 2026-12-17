import type { Metadata } from 'next'

import { CityPassport } from '@/components/widgets/CityPassport/CityPassport'
import { getCatalogCityPassport } from '@/services/music-catalog/live-catalog-api'
import { pageMetadata } from '@/shared/configs/site.config'
import { cityPassportUrl } from '@/utils/city-urls'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ cityId: string }>
}): Promise<Metadata> {
  const { cityId } = await params
  const city = await getCatalogCityPassport(cityId).catch(() => undefined)
  if (!city)
    return { title: 'Музыкальный паспорт города', robots: { index: false } }

  const { area, stats } = city
  const description =
    stats.artistCount === null
      ? 'Музыкальные жанры, группы и сольные исполнители города.'
      : `Исполнителей в каталоге города — ${new Intl.NumberFormat('ru').format(stats.artistCount)}. Музыкальные жанры, группы и сольные исполнители.`

  return pageMetadata(
    cityPassportUrl(area.id),
    `${area.name} — музыкальный паспорт`,
    description
  )
}

export default CityPassport
