import { useEffect, useState } from 'react'

type CatalogResult<T> =
  { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error' }

export function useCatalogResource<T>(
  load: (signal: AbortSignal) => Promise<T>
) {
  const [result, setResult] = useState<CatalogResult<T>>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    load(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ status: 'ready', data })
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ status: 'error' })
      })
    return () => controller.abort()
  }, [load, attempt])

  function retry() {
    setResult({ status: 'loading' })
    setAttempt((current) => current + 1)
  }

  return { result, retry }
}
