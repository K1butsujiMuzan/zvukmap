import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { Suspense } from 'react'

import { getCatalogProfile } from '@/services/music-catalog/live-catalog-api'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'

import { hasMapCity } from '../../MusicMap/data/load-map'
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
  await connection()
  const profile = await getCatalogProfile(artistId)
  if (!profile) notFound()

  const cityId = profile.artist.origin?.cityId
  return (
    <ArtistProfileView
      key={profile.artist.id}
      profile={profile}
      showCityMapLinks={cityId ? await hasMapCity(cityId) : false}
    />
  )
}
