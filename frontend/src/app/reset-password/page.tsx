import type { Metadata } from 'next'

import { ResetPasswordPage } from '@/components/widgets/Auth/AuthPage'

export const metadata: Metadata = {
  title: 'Смена пароля — ZvukMap',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
}

export default ResetPasswordPage
