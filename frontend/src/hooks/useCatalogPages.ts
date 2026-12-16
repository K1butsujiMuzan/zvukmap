'use client'

import { useCallback, useEffect, useRef, useState } from 'react'

import type { CatalogPage } from '@/shared/types/live-catalog'

export function useCatalogPages<Item extends { id: string }>(
  load: (
    cursor: string | undefined,
    signal: AbortSignal
  ) => Promise<CatalogPage<Item>>,
  initial?: CatalogPage<Item> | null
) {
  const [page, setPage] = useState(initial ?? undefined)
  const [loading, setLoading] = useState(initial === undefined)
  const [hasError, setHasError] = useState(initial === null)
  const request = useRef<AbortController | null>(null)

  const fetchPage = useCallback(
    (cursor?: string) => {
      if (request.current) return
      const controller = new AbortController()
      request.current = controller
      load(cursor, controller.signal)
        .then((next) => {
          if (controller.signal.aborted) return
          setPage((previous) => {
            if (!cursor || !previous) return next
            const items = new Map(previous.items.map((item) => [item.id, item]))
            for (const item of next.items) items.set(item.id, item)
            return {
              items: [...items.values()],
              nextCursor: next.nextCursor === cursor ? null : next.nextCursor,
            }
          })
        })
        .catch(() => {
          if (!controller.signal.aborted) setHasError(true)
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            request.current = null
            setLoading(false)
          }
        })
    },
    [load]
  )

  useEffect(() => {
    if (initial === undefined) void fetchPage()
    return () => {
      request.current?.abort()
      request.current = null
    }
  }, [fetchPage, initial])

  function loadMore() {
    if (request.current || (page && !page.nextCursor)) return
    setLoading(true)
    setHasError(false)
    void fetchPage(page?.nextCursor ?? undefined)
  }

  return {
    page,
    loading,
    hasError,
    loadMore,
  }
}
