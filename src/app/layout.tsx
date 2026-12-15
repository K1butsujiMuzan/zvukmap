import '../styles/styles.scss'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'ZvukMap',
}

type Props = {
  children: React.ReactNode
}

export default function RootLayout({ children }: Props) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  )
}
