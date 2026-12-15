import type { RefObject } from 'react'

import { MapIcon } from '../MapIcon'

import styles from './MapSidebar.module.scss'

export type MapTool = 'search' | 'filters'

type Props = {
  activeTool?: MapTool
  activeGenreName?: string
  panelId: string
  searchTrigger: RefObject<HTMLButtonElement | null>
  filterTrigger: RefObject<HTMLButtonElement | null>
  onToggleTool: (tool: MapTool) => void
}

const mockSections = [
  { icon: 'artists', name: 'Исполнители' },
  { icon: 'analytics', name: 'Аналитика' },
  { icon: 'tours', name: 'Гастроли' },
] as const

export function MapSidebar({
  activeTool,
  activeGenreName,
  panelId,
  searchTrigger,
  filterTrigger,
  onToggleTool,
}: Props) {
  return (
    <aside className={styles.sidebar} aria-label="Основная панель карты">
      <nav className={styles.items} aria-label="Разделы">
        <span className={styles.item} aria-current="page" title="Карта">
          <MapIcon name="map" />
          <span className="visually-hidden">Карта</span>
        </span>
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
          type="button"
          className={styles.item}
          disabled
          aria-label="Слои"
          title="Слои"
        >
          <MapIcon name="layers" />
        </button>
      </div>
    </aside>
  )
}
