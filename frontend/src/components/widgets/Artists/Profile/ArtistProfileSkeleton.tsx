import {
  Skeleton,
  SkeletonRows,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'

import styles from './ArtistProfile.module.scss'

export function ArtistProfileSkeleton() {
  return (
    <SkeletonStatus
      className={styles.profile}
      label="Загружаем профиль исполнителя…"
    >
      <Skeleton width={132} height={16} />
      <div className={styles.hero}>
        <Skeleton className={styles.heroArt} height="auto" />
        <div className={styles.heroInfo}>
          <Skeleton width={150} height={14} />
          <Skeleton width="74%" height="clamp(35px, 4vw, 58px)" />
          <Skeleton width="48%" height={17} />
          <Skeleton width="38%" height={25} shape="pill" />
          <div className={styles.actions}>
            <Skeleton width={162} height={38} />
            <Skeleton width={174} height={38} />
          </div>
        </div>
      </div>
      <div className={styles.tabs}>
        <Skeleton width={85} height={38} />
        <Skeleton width={116} height={38} />
        <Skeleton width={88} height={38} />
      </div>
      <div className={styles.columns}>
        <div className={styles.media}>
          <div className={styles.panel}>
            <Skeleton width="45%" height={25} />
            <SkeletonRows height={43} />
          </div>
          <div className={styles.panel}>
            <Skeleton width="41%" height={24} />
            <Skeleton height={86} />
          </div>
        </div>
        <div className={styles.details}>
          <div className={styles.panel}>
            <SkeletonRows count={2} height={22} />
          </div>
          <div className={styles.panel}>
            <SkeletonRows count={2} height={22} />
          </div>
        </div>
      </div>
    </SkeletonStatus>
  )
}
