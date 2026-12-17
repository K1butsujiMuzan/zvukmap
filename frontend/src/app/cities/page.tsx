import { CitiesDirectory } from '@/components/widgets/Cities/CitiesDirectory'
import { pageMetadata } from '@/shared/configs/site.config'

export const metadata = pageMetadata(
  '/cities',
  'Музыкальные города',
  'Города музыкального каталога, местные исполнители и музыкальные паспорта.'
)

export default CitiesDirectory
