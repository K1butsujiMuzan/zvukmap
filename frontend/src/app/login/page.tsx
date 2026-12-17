import type { Metadata } from 'next'

import { LoginPage } from '@/components/widgets/Auth/AuthPage'

export const metadata: Metadata = {
  title: 'Авторизация — ZvukMap',
  robots: { index: false, follow: false },
}

export default LoginPage
