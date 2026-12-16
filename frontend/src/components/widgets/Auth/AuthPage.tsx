import { Suspense } from 'react'
import type { ReactNode } from 'react'

import { SiteHeader } from '@/components/layouts/SiteHeader/SiteHeader'

import { AuthBackground } from './AuthBackground'
import { AuthForm } from './AuthForm'
import type { AuthMode } from './AuthForm'
import styles from './Auth.module.scss'

function AuthPage({ children }: { children: ReactNode }) {
  return (
    <div className={styles.page}>
      <AuthBackground />
      <SiteHeader floating showLogin={false} />
      <main className={styles.content}>{children}</main>
    </div>
  )
}

function AuthPageWithForm({ mode }: { mode: AuthMode }) {
  return (
    <AuthPage>
      <AuthForm mode={mode} />
    </AuthPage>
  )
}

export function LoginPage() {
  return <AuthPageWithForm mode="login" />
}

export function RegisterPage() {
  return <AuthPageWithForm mode="register" />
}

export function ForgotPasswordPage() {
  return <AuthPageWithForm mode="forgot" />
}

type ResetPasswordProps = {
  searchParams: Promise<{
    token?: string | string[]
    error?: string | string[]
  }>
}

export function ResetPasswordPage({ searchParams }: ResetPasswordProps) {
  return (
    <AuthPage>
      <Suspense
        fallback={
          <p className={styles.notice} role="status">
            Открываем форму смены пароля…
          </p>
        }
      >
        <ResetPasswordForm searchParams={searchParams} />
      </Suspense>
    </AuthPage>
  )
}

async function ResetPasswordForm({ searchParams }: ResetPasswordProps) {
  const { token, error } = await searchParams
  const resetToken = !error && typeof token === 'string' ? token : undefined

  return <AuthForm mode="reset" resetToken={resetToken} />
}
