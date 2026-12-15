import type { ArtistProfile } from '@/shared/types/music-catalog'

import { getMusicCatalog } from './get-music-catalog'

export async function getArtistProfile(
  id: string
): Promise<ArtistProfile | undefined> {
  const { artists } = await getMusicCatalog()
  const artist = artists.find((entry) => entry.id === id)
  if (!artist) return

  const { mockProfiles } = await import('./mock-artist-profiles')
  const details = mockProfiles[id]
  return details ? { artist, ...details } : { artist, releases: [], tracks: [] }
}
