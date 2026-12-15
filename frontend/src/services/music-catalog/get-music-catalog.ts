import type { MusicCatalog } from '@/shared/types/music-catalog'

export async function getMusicCatalog(): Promise<MusicCatalog> {
  const { mockCatalog } = await import('./mock-catalog')
  return mockCatalog
}
