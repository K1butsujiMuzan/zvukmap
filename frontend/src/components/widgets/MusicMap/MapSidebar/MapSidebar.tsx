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

const mockSections = [
  { icon: 'analytics', name: 'Аналитика' },
  { icon: 'tours', name: 'Гастроли' },
] as const

export function SectionSidebar() {
  return (
    <aside className={styles.sidebar} aria-label="Основная навигация">
      <Sections current="artists" />
    </aside>
  )
}

function Sections({ current }: { current: 'map' | 'artists' }) {
  return (
    <nav className={styles.items} aria-label="Разделы">
      <Link
        href={PAGES_CONFIG.MAIN}
        className={styles.item}
        aria-current={current === 'map' ? 'page' : undefined}
        aria-label="Карта"
        title="Карта"
      >
        <MapIcon name="map" />
      </Link>
      <Link
        href={PAGES_CONFIG.ARTISTS}
        className={styles.item}
        aria-current={current === 'artists' ? 'page' : undefined}
        aria-label="Исполнители"
        title="Исполнители"
      >
        <MapIcon name="artists" />
      </Link>
      {mockSections.map(({ icon, name }) => (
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
      ))}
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
