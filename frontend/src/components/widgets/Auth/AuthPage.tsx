import { SiteHeader } from '@/components/layouts/SiteHeader/SiteHeader'

import { AuthBackground } from './AuthBackground'
import { AuthForm } from './AuthForm'
import type { AuthMode } from './AuthForm'
import styles from './Auth.module.scss'

function AuthPage({ mode }: { mode: AuthMode }) {
  return (
    <div className={styles.page}>
      <AuthBackground />
      <SiteHeader floating showLogin={false} />
      <main className={styles.content}>
        <AuthForm mode={mode} />
      </main>
    </div>
  )
}

export function LoginPage() {
  return <AuthPage mode="login" />
}

export function RegisterPage() {
  return <AuthPage mode="register" />
}

export function ForgotPasswordPage() {
  return <AuthPage mode="forgot" />
}

export function ResetPasswordPage() {
  return <AuthPage mode="reset" />
}
