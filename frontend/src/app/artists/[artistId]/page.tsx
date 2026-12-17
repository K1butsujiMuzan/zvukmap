import type { Metadata } from 'next'

import { ArtistProfilePage } from '@/components/widgets/Artists/Profile/ArtistProfilePage'
import { getCatalogArtistIdentity } from '@/services/music-catalog/live-catalog-api'
import { pageMetadata } from '@/shared/configs/site.config'
import { artistProfileUrl } from '@/utils/artist-catalog-url'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ artistId: string }>
}): Promise<Metadata> {
  const { artistId } = await params
  const artist = await getCatalogArtistIdentity(artistId).catch(() => undefined)
  if (!artist) return { title: 'Профиль исполнителя', robots: { index: false } }

  const title = artist.disambiguation
    ? `${artist.name} (${artist.disambiguation})`
    : artist.name
  const details = [
    artist.origin?.cityName,
    ...artist.genres.map(({ name }) => name),
  ].filter(Boolean)

  return pageMetadata(
    artistProfileUrl(artist.id),
    title,
    details.length
      ? `${title} — ${details.slice(0, 4).join(' · ')}. Профиль исполнителя на ZvukMap.`
      : `${title} — профиль исполнителя на ZvukMap.`,
    artist.imageUrl ? { url: artist.imageUrl, alt: artist.name } : undefined
  )
}

export default ArtistProfilePage
