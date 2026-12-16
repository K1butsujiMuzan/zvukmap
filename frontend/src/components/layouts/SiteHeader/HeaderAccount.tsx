'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'

import { Skeleton } from '@/components/ui/Skeleton/Skeleton'
import { getSession, signOut } from '@/services/auth/auth-client'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'

import styles from './SiteHeader.module.scss'

export function HeaderAccount() {
  const [signedIn, setSignedIn] = useState<boolean>()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    getSession()
      .then((user) => {
        if (active) setSignedIn(Boolean(user))
      })
      .catch(() => {
        if (active) setSignedIn(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function leave() {
    setIsSigningOut(true)
    setError('')
    try {
      await signOut()
      setSignedIn(false)
    } catch {
      setError('Не удалось выйти. Попробуйте ещё раз.')
    } finally {
      setIsSigningOut(false)
    }
  }

  if (signedIn === undefined) {
    return (
      <div className={styles.accountLoading} role="status">
        <span className="visually-hidden">Проверяем сеанс…</span>
        <Skeleton height={40} shape="pill" />
      </div>
    )
  }

  if (!signedIn) {
    return (
      <Link className={styles.login} href={PAGES_CONFIG.LOGIN}>
        <AccountIcon />
        Войти
      </Link>
    )
  }

  return (
    <div className={styles.account}>
      <button
        className={styles.login}
        type="button"
        disabled={isSigningOut}
        aria-label={isSigningOut ? 'Выходим из аккаунта…' : undefined}
        aria-busy={isSigningOut || undefined}
        onClick={leave}
      >
        <AccountIcon />
        {isSigningOut ? <Skeleton width={42} height={12} /> : 'Выйти'}
      </button>
      {error && (
        <p className={styles.accountError} role="status">
          {error}
        </p>
      )}
    </div>
  )
}

function AccountIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="7" r="4" />
      <path d="M4 21v-2a7 7 0 0 1 7-7h2a7 7 0 0 1 7 7v2" />
    </svg>
  )
}
