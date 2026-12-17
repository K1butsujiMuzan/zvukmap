import { Suspense } from 'react'

import { Skeleton, SkeletonStatus } from '@/components/ui/Skeleton/Skeleton'
import { AnalyticsDashboard } from './AnalyticsDashboard'
import { OverviewSkeleton } from './AnalyticsLoading'

import styles from './Analytics.module.scss'

export function Analytics() {
  return (
    <Suspense fallback={<AnalyticsSkeleton />}>
      <AnalyticsDashboard />
    </Suspense>
  )
}

function AnalyticsSkeleton() {
  return (
    <SkeletonStatus className={styles.page} label="Загружаем аналитику…">
      <div className={styles.pageHeader}>
        <Skeleton width="min(380px, 78%)" height={40} />
        <Skeleton width={133} height={39} />
      </div>
      <div className={styles.tabs}>
        {[98, 137, 161].map((width) => (
          <Skeleton key={width} width={width} height={34} />
        ))}
      </div>
      <div className={styles.filters}>
        {[0, 1, 2, 3].map((item) => (
          <Skeleton height={40} key={item} />
        ))}
      </div>
      <OverviewSkeleton />
    </SkeletonStatus>
  )
}
