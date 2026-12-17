import '../styles/styles.scss'
import type { Metadata, Viewport } from 'next'

import { ThemeProvider } from '@/components/providers/ThemeProvider'
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  THEME_COLOR,
  siteUrl,
} from '@/shared/configs/site.config'

export const metadata: Metadata = {
  title: { default: SITE_NAME, template: `%s — ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  metadataBase: siteUrl,
  appleWebApp: { title: SITE_NAME, statusBarStyle: 'default' },
  icons: { apple: '/images/apple-touch-icon.png' },
}

export const viewport: Viewport = { themeColor: THEME_COLOR }

type Props = {
  children: React.ReactNode
}

export default function RootLayout({ children }: Props) {
  return (
    <html lang="ru" suppressHydrationWarning>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  )
}
