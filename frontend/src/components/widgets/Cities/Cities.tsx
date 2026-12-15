import { getCatalogCities } from '@/services/music-catalog/get-catalog-cities'

import { CitiesDirectory } from './CitiesDirectory'

export async function Cities() {
  const { cities, hasDemo } = await getCatalogCities()

  return <CitiesDirectory cities={cities} hasDemo={hasDemo} />
}
