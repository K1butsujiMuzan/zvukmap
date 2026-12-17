import {
  Skeleton,
  SkeletonRows,
  SkeletonStatus,
} from '@/components/ui/Skeleton/Skeleton'

import styles from './Analytics.module.scss'

export function OverviewSkeleton() {
  return (
    <SkeletonStatus label="Загружаем показатели аналитики…">
      <div className={styles.stats}>
        {[0, 1, 2, 3].map((item) => (
          <Skeleton height={78} key={item} />
        ))}
      </div>
      <div className={styles.dashboardGrid}>
        <div className={styles.panel}>
          <Skeleton height={238} />
        </div>
        <div className={styles.panel}>
          <SkeletonRows count={6} height={29} />
        </div>
      </div>
    </SkeletonStatus>
  )
}

export function AnalyticsError({
  message,
  retry,
}: {
  message: string
  retry: () => void
}) {
  return (
    <div className={styles.empty} role="status">
      <p>{message}</p>
      <button className={styles.control} type="button" onClick={retry}>
        Повторить
      </button>
    </div>
  )
}
