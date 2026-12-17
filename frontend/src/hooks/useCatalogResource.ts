import { useEffect, useState } from 'react'

type CatalogResult<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error' }

const loading = { status: 'loading' } as const

export function useCatalogResource<T>(
  load: ((signal: AbortSignal) => Promise<T>) | undefined
) {
  const [resource, setResource] = useState<{
    load: typeof load
    result: CatalogResult<T>
  }>()
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!load) return
    const controller = new AbortController()
    load(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted)
          setResource({ load, result: { status: 'ready', data } })
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResource({ load, result: { status: 'error' } })
      })
    return () => controller.abort()
  }, [load, attempt])

  function retry() {
    setResource(undefined)
    setAttempt((current) => current + 1)
  }

  return {
    result: resource?.load === load ? (resource?.result ?? loading) : loading,
    retry,
  }
}
