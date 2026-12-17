export const MAP_LEVEL_LABELS = {
  city: 'Города',
  region: 'Регионы',
} as const

export const MAP_METRICS = {
  artists: { label: 'Исполнители', countLabel: 'исполнителей' },
  group: { label: 'Музыкальные группы', countLabel: 'групп' },
  solo: { label: 'Сольные исполнители', countLabel: 'сольных исполнителей' },
} as const

export const MAP_VISUALIZATIONS = {
  standard: 'Стандартная карта',
  heatmap: 'Тепловая карта',
} as const

export type MapLayerSettings = {
  level: keyof typeof MAP_LEVEL_LABELS
  metric: keyof typeof MAP_METRICS
  visualization: keyof typeof MAP_VISUALIZATIONS
}

export type MapLayerCounts = {
  counts: ReadonlyMap<string, number>
  maximum: number
}

export const DEFAULT_MAP_LAYER: MapLayerSettings = {
  level: 'city',
  metric: 'artists',
  visualization: 'standard',
}
