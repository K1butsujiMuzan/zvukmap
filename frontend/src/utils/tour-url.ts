import { PAGES_CONFIG } from '@/shared/configs/pages.config'

export function tourUrl(cityIds: readonly string[] = []) {
  const params = new URLSearchParams()
  for (const id of new Set(cityIds)) params.append('city', id)
  return params.size ? `${PAGES_CONFIG.TOURS}?${params}` : PAGES_CONFIG.TOURS
}
