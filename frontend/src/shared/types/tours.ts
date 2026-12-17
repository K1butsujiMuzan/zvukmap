import type { CatalogArtist } from './live-catalog'

export type TourStop = {
  id: string
  name: string
  coordinates: [number, number] | null
  artistCount: number | null
}

export type TourPartner = CatalogArtist & {
  cityMatch: 'primary' | 'additional'
}
