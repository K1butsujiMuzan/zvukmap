import Image from 'next/image'

import type { CatalogImageAttribution } from '@/shared/types/live-catalog'

import styles from './ArtistArtwork.module.scss'

export function ArtistArtwork({
  imageUrl,
  attribution,
  className,
}: {
  imageUrl?: string
  attribution?: CatalogImageAttribution
  className: string
}) {
  return (
    <div className={`${styles.artwork} ${className}`}>
      {imageUrl ? (
        <Image src={imageUrl} alt="" fill unoptimized />
      ) : (
        <div className={styles.record} aria-hidden="true" />
      )}
      {imageUrl && attribution && (
        <details className={styles.credit}>
          <summary>Фото и лицензия</summary>
          <p>
            <a href={attribution.filePageUrl} target="_blank" rel="noreferrer">
              {attribution.author}
            </a>
            {' · '}
            <a href={attribution.licenseUrl} target="_blank" rel="noreferrer">
              {attribution.licenseName}
            </a>
          </p>
          <p>{attribution.attributionText}</p>
        </details>
      )}
    </div>
  )
}
