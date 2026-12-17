import type { Metadata } from 'next'

import { RegisterPage } from '@/components/widgets/Auth/AuthPage'

export const metadata: Metadata = {
  title: 'Регистрация — ZvukMap',
  robots: { index: false, follow: false },
}

export default RegisterPage
