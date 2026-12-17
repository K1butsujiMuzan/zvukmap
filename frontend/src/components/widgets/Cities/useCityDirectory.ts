import { useEffect, useRef, useState } from 'react'

import { getCityDirectoryPage } from '@/services/music-catalog/live-catalog-client'
import type { CatalogCitySummary } from '@/shared/types/live-catalog'

export function useCityDirectory() {
  const [cities, setCities] = useState<CatalogCitySummary[]>([])
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [attempt, setAttempt] = useState(0)
  const nextCursor = useRef<string | undefined>(undefined)

  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    const seen = new Set<string>()

    async function load() {
      try {
        do {
          const cursor = nextCursor.current
          const page = await getCityDirectoryPage(cursor, signal)
          if (signal.aborted) return
          if (cursor) seen.add(cursor)
          if (page.nextCursor && seen.has(page.nextCursor))
            throw new Error('Repeated city cursor')

          setCities((previous) => {
            const merged = new Map(previous.map((city) => [city.id, city]))
            for (const city of page.items) merged.set(city.id, city)
            return [...merged.values()]
          })
          nextCursor.current = page.nextCursor ?? undefined
        } while (nextCursor.current)
        setStatus('ready')
      } catch {
        if (!signal.aborted) setStatus('error')
      }
    }

    void load()
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setStatus('loading')
    setAttempt((value) => value + 1)
  }

  return { cities, status, retry }
}
