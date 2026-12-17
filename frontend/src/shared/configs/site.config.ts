import type { Metadata } from 'next'

export const SITE_NAME = 'ZvukMap'
export const SITE_DESCRIPTION =
  'Музыкальная карта мира, каталог исполнителей, география жанров и планирование гастролей.'
export const THEME_COLOR = '#0b171d'

function readSiteUrl() {
  const value = process.env.ZVUKMAP_SITE_URL
  if (!value) return

  const url = new URL(value)
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.href !== `${url.origin}/`
  ) {
    throw new Error('ZVUKMAP_SITE_URL must be an HTTP(S) origin')
  }
  return url
}

export const siteUrl = readSiteUrl()

export function pageMetadata(
  path: string,
  title: string,
  description: string,
  image?: { url: string; alt: string }
): Metadata {
  const url = siteUrl && new URL(path, siteUrl)
  const images = image
    ? [image]
    : siteUrl
      ? [
          {
            url: '/images/og-zvukmap.png',
            width: 1200,
            height: 630,
            alt: SITE_NAME,
          },
        ]
      : undefined

  return {
    title,
    description,
    alternates: url && { canonical: url },
    openGraph: {
      type: 'website',
      locale: 'ru_RU',
      siteName: SITE_NAME,
      url,
      title,
      description,
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images,
    },
  }
}
