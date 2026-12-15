import type { ArtistKind } from '@/shared/types/music-catalog'

export const ARTIST_KIND_LABELS: Record<ArtistKind, string> = {
  group: 'Музыкальная группа',
  solo: 'Сольный исполнитель',
}

export const ARTIST_KIND_OPTIONS: readonly { id: ArtistKind; name: string }[] =
  [
    { id: 'group', name: 'Музыкальные группы' },
    { id: 'solo', name: 'Сольные исполнители' },
  ]

export const ARTIST_AVAILABILITY_FILTERS = [
  { key: 'hasCompositions', param: 'tracks', label: 'Есть композиции' },
  {
    key: 'hasMusicLinks',
    param: 'music',
    label: 'Есть ссылки на музыкальные платформы',
  },
  { key: 'hasSocialLinks', param: 'social', label: 'Есть социальные сети' },
  {
    key: 'hasProfessionalContacts',
    param: 'contacts',
    label: 'Есть профессиональные контакты',
  },
] as const
