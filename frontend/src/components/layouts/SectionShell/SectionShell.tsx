import Link from 'next/link'
import type { ReactNode } from 'react'

import { ThemeSwitch } from '@/components/ui/ThemeSwitch/ThemeSwitch'
import {
  SectionSidebar,
  type Section,
} from '@/components/widgets/MusicMap/MapSidebar/MapSidebar'
import { PAGES_CONFIG } from '@/shared/configs/pages.config'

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
      <header className={styles.header}>
        <Link
          className={styles.brand}
          href={PAGES_CONFIG.MAIN}
          aria-label="ZvukMap — музыкальная карта"
        >
          <svg
            className={styles.mark}
            viewBox="0 0 200 200"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              className={styles.accent}
              d="M82.8182 91.4574L100 118.091L117.182 91.4574L100 64.8242Z"
            />
            <path d="M77.7647 90.4523L55.5 128.5C55.5 128.5 29 71 25 61C21 51 23 35 28.2402 25C33.4804 15 45.4224 0 45.4224 0Z" />
            <path d="M61.5935 143.719L100 148.744L138.407 143.719L145.482 146.734L150.535 172.864H156.599L153.567 141.709L140.428 132.663L120.214 98.4925L100 128.643L79.7861 98.4925L59.5721 132.663L46.4331 141.709L43.401 172.864H49.4652L54.5186 146.734Z" />
            <path d="M42.3903 117.588L50.4758 131.658L24.1973 116.583L23.187 95.4774H28.2405L33.294 111.558Z M149.524 131.658L175.803 116.583L176.813 95.4774H171.76L166.706 111.558L157.61 117.588Z" />
            <path
              className={styles.accent}
              d="M50.4758 131.658L21 121L23.187 95.4774L24.1973 116.583Z M149.524 131.658L175.803 116.583L176.813 95.4774L179 121Z"
            />
            <path d="M100 155.779L129.31 151.759L100 186L70.6898 151.759Z" />
            <path
              className={styles.accent}
              d="M129.31 158L100 200L70.6898 158L100 190Z"
            />
            <path
              className={styles.accent}
              d="M55.5 128.5L21.1655 67.8393C13.8714 55.2764 16.1119 29.0453 28.2402 14.5729C33.2937 8.54277 45.4224 0 45.4224 0C45.4224 0 33.4804 15 28.2402 25C23 35 21 51 25 61C29 71 55.5 128.5 55.5 128.5Z"
            />
            <path d="M122.235 90.4523L144.5 128.5C144.5 128.5 171 71 175 61C179 51 177 35 171.76 25C166.52 15 154.578 0 154.578 0Z" />
            <path
              className={styles.accent}
              d="M144.5 128.5L178.834 67.8392C186.129 55.2764 183.888 29.0452 171.76 14.5729C166.706 8.54272 154.578 0 154.578 0C154.578 0 166.52 15 171.76 25C177 35 179 51 175 61C171 71 144.5 128.5 144.5 128.5Z"
            />
          </svg>
          <span>zvukmap</span>
        </Link>
        <ThemeSwitch />
      </header>
      <div className={styles.layout}>
        <div className={styles.navigation}>
          <SectionSidebar current={current} />
        </div>
        <div className={styles.content}>{children}</div>
      </div>
    </div>
  )
}
