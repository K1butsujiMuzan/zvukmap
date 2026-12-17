import type { MetadataRoute } from 'next'

import {
  SITE_DESCRIPTION,
  SITE_NAME,
  THEME_COLOR,
} from '@/shared/configs/site.config'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: `${SITE_NAME} — музыкальная карта мира`,
    short_name: SITE_NAME,
    description: SITE_DESCRIPTION,
    lang: 'ru',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: THEME_COLOR,
    theme_color: THEME_COLOR,
    icons: [192, 512].map((size) => ({
      src: `/images/icon-${size}.png`,
      sizes: `${size}x${size}`,
      type: 'image/png',
      purpose: 'any',
    })),
  }
}
