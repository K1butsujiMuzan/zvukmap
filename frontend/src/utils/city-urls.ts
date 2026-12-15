import { PAGES_CONFIG } from '@/shared/configs/pages.config'

export function cityPassportUrl(cityId: string, genreId?: string) {
  const path = `${PAGES_CONFIG.CITIES}/${encodeURIComponent(cityId)}`
  return genreId ? `${path}?${new URLSearchParams({ genre: genreId })}` : path
}

export function cityMapUrl(cityId: string) {
  return `${PAGES_CONFIG.MAIN}?${new URLSearchParams({ city: cityId })}`
}
