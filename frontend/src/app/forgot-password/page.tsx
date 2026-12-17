import type { Metadata } from 'next'

import { ForgotPasswordPage } from '@/components/widgets/Auth/AuthPage'

export const metadata: Metadata = {
  title: 'Восстановление пароля — ZvukMap',
  robots: { index: false, follow: false },
}

export default ForgotPasswordPage
