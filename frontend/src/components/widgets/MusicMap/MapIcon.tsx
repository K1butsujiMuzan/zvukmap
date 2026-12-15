const paths = {
  map: 'm3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15',
  artists:
    'M15 20v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2m18 0v-2a4 4 0 0 0-3-3.9M12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm4-2.9a3 3 0 0 1 0 5.8',
  analytics: 'M4 20v-5m5 5V9m5 11V4m5 16V7',
  tours:
    'M7 17h7a4 4 0 0 0 0-8h-4a2 2 0 0 1 0-4h5m5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0ZM7 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  search:
    'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Zm-1.75 4.75 4.25 4.25',
  filters:
    'M3 7h5m5 0h8M3 17h10m5 0h3m-8-10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  layers: 'm12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5m-18 4 9 5 9-5',
  location:
    'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Zm-4.5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-10 4v-5m0-3h.01',
  chevron: 'm6 9 6 6 6-6',
} as const

export function MapIcon({ name }: { name: keyof typeof paths }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}
