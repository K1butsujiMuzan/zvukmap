import type { ReactNode } from 'react'

import { SiteHeader } from '@/components/layouts/SiteHeader/SiteHeader'
import {
  SectionSidebar,
  type Section,
} from '@/components/widgets/MusicMap/MapSidebar/MapSidebar'

import styles from './SectionShell.module.scss'

export function SectionShell({
  children,
  current,
}: {
  children: ReactNode
  current: Section
}) {
  return (
    <div className={styles.shell}>
      <SiteHeader />
      <div className={styles.layout}>
        <div className={styles.navigation}>
          <SectionSidebar current={current} />
        </div>
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  )
}
