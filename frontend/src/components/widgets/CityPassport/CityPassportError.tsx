'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useTransition } from 'react'

import { PAGES_CONFIG } from '@/shared/configs/pages.config'

import { ArtistCardsSkeleton } from '../Artists/ArtistCardsSkeleton'
import styles from './CityPassport.module.scss'

export function CityPassportError({ retry }: { retry: () => void }) {
  return (
    <main className={styles.page}>
      <Link href={PAGES_CONFIG.CITIES} className={styles.textLink}>
        ← Ко всем городам
      </Link>
      <h1 className={styles.cityName}>
        Не удалось загрузить музыкальный паспорт
      </h1>
      <div>
        <button type="button" className={styles.secondary} onClick={retry}>
          Повторить
        </button>
      </div>
    </main>
  )
}

export function CityArtistsError() {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  if (pending)
    return <ArtistCardsSkeleton className={styles.artistList} compact />

  return (
    <div className={styles.empty}>
      <p role="status">Не удалось загрузить исполнителей.</p>
      <button
        type="button"
        className={`${styles.secondary} ${styles.retry}`}
        onClick={() => startTransition(() => router.refresh())}
      >
        Повторить
      </button>
    </div>
  )
}
