'use client'

import Link from 'next/link'

import { PAGES_CONFIG } from '@/shared/configs/pages.config'

import styles from './ArtistProfile.module.scss'

export function ArtistProfileError({ retry }: { retry: () => void }) {
  return (
    <main className={styles.profile}>
      <h1 className={styles.artistName}>Не удалось загрузить профиль</h1>
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={retry}>
          Повторить
        </button>
        <Link href={PAGES_CONFIG.ARTISTS} className={styles.textLink}>
          ← К исполнителям
        </Link>
      </div>
    </main>
  )
}
