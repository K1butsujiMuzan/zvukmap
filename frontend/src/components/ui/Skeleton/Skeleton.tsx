import type { CSSProperties, ReactNode } from 'react'

import styles from './Skeleton.module.scss'

export function Skeleton({
  width,
  height,
  shape,
  className,
}: {
  width?: CSSProperties['inlineSize']
  height?: CSSProperties['blockSize']
  shape?: 'pill' | 'circle'
  className?: string
}) {
  return (
    <span
      className={className ? `${styles.bone} ${className}` : styles.bone}
      style={{ inlineSize: width, blockSize: height }}
      data-shape={shape}
      aria-hidden="true"
    />
  )
}

export function SkeletonStatus({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={className ? `${styles.status} ${className}` : styles.status}
    >
      <span className="visually-hidden" role="status">
        {label}
      </span>
      {children}
    </div>
  )
}

export function SkeletonRows({
  count = 3,
  height = 40,
}: {
  count?: number
  height?: number
}) {
  return (
    <div className={styles.rows} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <Skeleton key={index} height={height} />
      ))}
    </div>
  )
}

export function SkeletonMap() {
  return (
    <SkeletonStatus label="Загружаем карту…" className={styles.map}>
      <div className={styles.mapTiles} aria-hidden="true">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} />
        ))}
      </div>
    </SkeletonStatus>
  )
}
