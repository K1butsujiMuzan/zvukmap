import type { MetadataRoute } from 'next'

import { PAGES_CONFIG } from '@/shared/configs/pages.config'
import { siteUrl } from '@/shared/configs/site.config'

export default function sitemap(): MetadataRoute.Sitemap {
  if (!siteUrl) return []

  return [
    PAGES_CONFIG.MAIN,
    PAGES_CONFIG.ARTISTS,
    PAGES_CONFIG.CITIES,
    PAGES_CONFIG.ANALYTICS,
    PAGES_CONFIG.TOURS,
  ].map((path) => ({ url: new URL(path, siteUrl).href }))
}
