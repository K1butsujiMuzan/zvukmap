import type { MetadataRoute } from 'next'

import { siteUrl } from '@/shared/configs/site.config'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/auth/'] },
    sitemap: siteUrl && new URL('/sitemap.xml', siteUrl).href,
  }
}
