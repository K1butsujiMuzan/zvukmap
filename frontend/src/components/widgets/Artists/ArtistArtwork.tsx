import Image from 'next/image'

import styles from './ArtistArtwork.module.scss'

export function ArtistArtwork({
  imageUrl,
  className,
}: {
  imageUrl?: string
  className: string
}) {
  return (
    <div className={`${styles.artwork} ${className}`} aria-hidden="true">
      {imageUrl ? (
        <Image src={imageUrl} alt="" fill unoptimized />
      ) : (
        <div className={styles.record} />
      )}
    </div>
  )
}
