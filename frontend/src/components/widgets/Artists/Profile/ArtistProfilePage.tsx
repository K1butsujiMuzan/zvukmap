import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Suspense } from 'react'

import { getArtistProfile } from '@/services/music-catalog/get-artist-profile'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'

import { ArtistProfileView } from './ArtistProfileView'

import styles from './ArtistProfile.module.scss'

export function ArtistProfileNotFound() {
  return (
    <main className={styles.profile}>
      <h1 className={styles.artistName}>Исполнитель не найден</h1>
      <Link href={PAGES_CONFIG.ARTISTS} className={styles.textLink}>
        ← К исполнителям
      </Link>
    </main>
  )
}

function ProfileLoading() {
  return <p role="status">Загружаем профиль исполнителя…</p>
}

export function ArtistProfilePage({
  params,
}: {
  params: Promise<{ artistId: string }>
}) {
  return (
    <Suspense fallback={<ProfileLoading />}>
      <ProfileData params={params} />
    </Suspense>
  )
}

async function ProfileData({
  params,
}: {
  params: Promise<{ artistId: string }>
}) {
  const { artistId } = await params
  const profile = await getArtistProfile(artistId)
  if (!profile) notFound()

  return <ArtistProfileView profile={profile} />
}
