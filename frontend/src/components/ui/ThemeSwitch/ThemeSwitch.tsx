'use client'

import { useTheme } from 'next-themes'

import { useIsMounted } from '@/hooks/use-is-mounted'

import { Skeleton } from '../Skeleton/Skeleton'
import styles from './ThemeSwitch.module.scss'

export function ThemeSwitch() {
  const isMounted = useIsMounted()
  const { resolvedTheme, setTheme } = useTheme()

  if (!isMounted) {
    return <Skeleton width={72} height={40} shape="pill" />
  }

  return (
    <label className={styles.track}>
      <input
        className={styles.input}
        type="checkbox"
        role="switch"
        aria-label="Тёмная тема"
        checked={resolvedTheme === 'dark'}
        onChange={(event) =>
          setTheme(event.currentTarget.checked ? 'dark' : 'light')
        }
      />
      <span className={styles.thumb} aria-hidden="true">
        <svg className={styles.sun} viewBox="0 0 24 24" fill="none">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42m0-14.14-1.42 1.42m-11.3 11.3-1.42 1.42" />
        </svg>
        <svg className={styles.moon} viewBox="0 0 24 24" fill="none">
          <path d="M20.5 15.1A8.6 8.6 0 0 1 8.9 3.5a8.8 8.8 0 1 0 11.6 11.6Z" />
        </svg>
      </span>
    </label>
  )
}
