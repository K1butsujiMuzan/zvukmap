import type { Metadata } from 'next'

import { CitiesDirectory } from '@/components/widgets/Cities/CitiesDirectory'

export const metadata: Metadata = {
  title: 'Музыкальные города — ZvukMap',
  description:
    'Города музыкального каталога, местные исполнители и музыкальные паспорта.',
}

export default CitiesDirectory
