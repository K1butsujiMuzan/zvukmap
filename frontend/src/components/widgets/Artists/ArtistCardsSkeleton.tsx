import { Skeleton, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'

import styles from './Artists.module.scss'

export function ArtistCardsSkeleton({
  label = 'Загружаем исполнителей…',
  className = styles.grid,
  compact = false,
  count = 4,
}: {
  label?: string
  className?: string
  compact?: boolean
  count?: number
}) {
  return (
    <SkeletonStatus label={label} className={className}>
      {Array.from({ length: count }, (_, index) => (
        <div
          className={styles.card}
          data-compact={compact || undefined}
          key={index}
          aria-hidden="true"
        >
          <Skeleton className={styles.cover} height="auto" />
          <div className={styles.cardBody}>
            <Skeleton width="68%" height={20} />
            <Skeleton width="45%" height={13} />
            <Skeleton width="57%" height={14} />
            <div className={styles.cardLinks}>
              <Skeleton width="64%" height={27} shape="pill" />
            </div>
          </div>
        </div>
      ))}
    </SkeletonStatus>
  )
}
