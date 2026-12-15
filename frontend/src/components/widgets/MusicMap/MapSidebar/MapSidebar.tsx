import Link from 'next/link'
import type { RefObject } from 'react'

import { PAGES_CONFIG } from '@/shared/configs/pages.config'

import { MapIcon } from '../MapIcon'

import styles from './MapSidebar.module.scss'

export type MapTool = 'search' | 'filters' | 'layers'

type Props = {
  activeTool?: MapTool
  activeGenreName?: string
  panelId: string
  searchTrigger: RefObject<HTMLButtonElement | null>
  filterTrigger: RefObject<HTMLButtonElement | null>
  layerTrigger: RefObject<HTMLButtonElement | null>
  onToggleTool: (tool: MapTool) => void
}

const sections = [
  { icon: 'map', name: 'Карта', href: PAGES_CONFIG.MAIN },
  { icon: 'artists', name: 'Исполнители', href: PAGES_CONFIG.ARTISTS },
  { icon: 'analytics', name: 'Аналитика', href: PAGES_CONFIG.ANALYTICS },
  { icon: 'tours', name: 'Гастроли', href: undefined },
  { icon: 'cities', name: 'Города', href: PAGES_CONFIG.CITIES },
] as const

export type Section = (typeof sections)[number]['icon']

export function SectionSidebar({ current }: { current: Section }) {
  return (
    <aside className={styles.sidebar} aria-label="Основная навигация">
      <Sections current={current} />
    </aside>
  )
}

function Sections({ current }: { current: Section }) {
  return (
    <nav className={styles.items} aria-label="Разделы">
      {sections.map(({ icon, name, href }) =>
        href ? (
          <Link
            key={icon}
            href={href}
            className={styles.item}
            aria-current={current === icon ? 'page' : undefined}
            aria-label={name}
            title={name}
          >
            <MapIcon name={icon} />
          </Link>
        ) : (
          <button
            key={icon}
            type="button"
            className={styles.item}
            disabled
            aria-label={name}
            title={name}
          >
            <MapIcon name={icon} />
          </button>
        )
      )}
    </nav>
  )
}

export function MapSidebar({
  activeTool,
  activeGenreName,
  panelId,
  searchTrigger,
  filterTrigger,
  layerTrigger,
  onToggleTool,
}: Props) {
  return (
    <aside className={styles.sidebar} aria-label="Основная панель карты">
      <Sections current="map" />

      <div
        className={`${styles.items} ${styles.tools}`}
        role="group"
        aria-label="Инструменты карты"
      >
        <button
          ref={searchTrigger}
          type="button"
          className={styles.item}
          aria-label="Поиск по карте"
          aria-expanded={activeTool === 'search'}
          aria-controls={activeTool === 'search' ? panelId : undefined}
          title="Поиск по карте"
          onClick={() => onToggleTool('search')}
        >
          <MapIcon name="search" />
        </button>
        <button
          ref={filterTrigger}
          type="button"
          className={styles.item}
          aria-label={
            activeGenreName
              ? `Фильтры карты, выбран жанр «${activeGenreName}»`
              : 'Фильтры карты'
          }
          aria-expanded={activeTool === 'filters'}
          aria-controls={activeTool === 'filters' ? panelId : undefined}
          data-active-filter={Boolean(activeGenreName)}
          title="Фильтры карты"
          onClick={() => onToggleTool('filters')}
        >
          <MapIcon name="filters" />
        </button>
        <button
          ref={layerTrigger}
          type="button"
          className={styles.item}
          aria-label="Слои"
          aria-expanded={activeTool === 'layers'}
          aria-controls={activeTool === 'layers' ? panelId : undefined}
          title="Слои"
          onClick={() => onToggleTool('layers')}
        >
          <MapIcon name="layers" />
        </button>
      </div>
    </aside>
  )
}
