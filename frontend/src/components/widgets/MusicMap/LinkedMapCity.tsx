import { useSearchParams } from 'next/navigation'
import { useEffect, useRef } from 'react'

import type { WorldDetails } from './project-map'

type Props = {
  details?: WorldDetails
  ready: boolean
  onRequest: (id: string | null) => void
  onSelect: (city: WorldDetails['cities'][number]) => void
}

export function LinkedMapCity({ details, ready, onRequest, onSelect }: Props) {
  const cityId = useSearchParams().get('city')
  const opened = useRef<string | null>(null)

  useEffect(() => onRequest(cityId), [cityId, onRequest])
  useEffect(() => {
    if (!cityId) {
      opened.current = null
      return
    }

    if (!ready || !details || opened.current === cityId) return
    opened.current = cityId
    const city = details.cities.find(({ place }) => place.id === cityId)
    if (city) onSelect(city)
  }, [cityId, details, onSelect, ready])

  return null
}
