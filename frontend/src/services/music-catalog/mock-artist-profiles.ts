import type { ArtistProfile, MusicRelease } from '@/shared/types/music-catalog'

type Details = Omit<ArtistProfile, 'artist'>

const cloudsCover = '/images/artists/release-clouds.webp'
const forestCover = '/images/artists/release-forest.webp'
const nightCover = '/images/artists/release-night.webp'
const towerCover = '/images/artists/release-tower.webp'

const demoReleases: readonly MusicRelease[] = [
  {
    id: 'concrete',
    title: 'На уровне крыш',
    type: 'album',
    year: 2025,
    imageUrl: towerCover,
  },
  {
    id: 'red-sky',
    title: 'Красное небо',
    type: 'single',
    year: 2024,
    imageUrl: cloudsCover,
  },
  {
    id: 'after-rain',
    title: 'После дождя',
    type: 'album',
    year: 2023,
    imageUrl: forestCover,
  },
  {
    id: 'night',
    title: 'Пустые улицы',
    type: 'single',
    year: 2022,
    imageUrl: nightCover,
  },
  {
    id: 'rough-sea',
    title: 'Линия берега',
    type: 'ep',
    year: 2021,
    imageUrl: '/images/artists/release-sea.webp',
  },
  {
    id: 'bridge',
    title: 'На том берегу',
    type: 'single',
    year: 2020,
    imageUrl: '/images/artists/release-bridge.webp',
  },
]

const demoSongs: readonly [
  title: string,
  durationSeconds: number,
  releaseId: string,
][] = [
  ['Контур', 222, 'concrete'],
  ['На уровне крыш', 258, 'concrete'],
  ['Края города', 204, 'concrete'],
  ['Выше проводов', 275, 'concrete'],
  ['Белый шум', 236, 'concrete'],
  ['Первый трамвай', 312, 'concrete'],
  ['Параллели', 248, 'concrete'],
  ['Рассвет', 207, 'concrete'],
  ['Красное небо', 236, 'red-sky'],
  ['Вода', 264, 'after-rain'],
  ['После дождя', 198, 'after-rain'],
  ['Разговор', 302, 'after-rain'],
  ['Между строк', 227, 'after-rain'],
  ['Тихий час', 252, 'after-rain'],
  ['Остановки', 201, 'after-rain'],
  ['Север', 249, 'after-rain'],
  ['Зарево', 255, 'after-rain'],
  ['Горизонт', 233, 'after-rain'],
  ['На выезде', 190, 'after-rain'],
  ['Пустые улицы', 218, 'night'],
  ['Линия берега', 213, 'rough-sea'],
  ['Соль', 244, 'rough-sea'],
  ['Прилив', 253, 'rough-sea'],
  ['На том берегу', 205, 'bridge'],
]

const ariaAlbum: MusicRelease = {
  id: 'maniya-velichiya',
  title: 'Мания величия',
  type: 'album',
  year: 1985,
  listenUrl: 'https://zvuk.com/release/2532804',
  sourceUrl: 'https://www.aria.ru/albums/nomernoy-albom/maniya-velichiya',
}

const ariaSongs: readonly [string, number][] = [
  ['Это Рок', 354],
  ['Тореро', 329],
  ['Волонтёр', 505],
  ['Бивни Чёрных Скал', 291],
  ['Мания Величия', 109],
  ['Жизнь Задаром', 259],
  ['Мечты', 317],
  ['Позади Америка', 315],
]

function demoSingle(title: string, id: number, cover: string): Details {
  const releaseId = `single-${id}`
  return {
    releases: [
      { id: releaseId, title, type: 'single', year: 2025, imageUrl: cover },
    ],
    tracks: [
      {
        id: releaseId,
        title,
        durationSeconds: 230,
        releaseId,
        previewUrl: `/artists/previews/${id}`,
      },
    ],
  }
}

export const mockProfiles: Readonly<Partial<Record<string, Details>>> = {
  aria: {
    foundedYear: 1985,
    bio: [
      'Московская хеви-метал-группа. Своим официальным днём рождения коллектив считает выход дебютного альбома «Мания величия» в октябре 1985 года.',
    ],
    releases: [ariaAlbum],
    tracks: ariaSongs.map(([title, durationSeconds], index) => ({
      id: `aria-${index + 1}`,
      title,
      durationSeconds,
      releaseId: ariaAlbum.id,
    })),
  },
  'demo-band-01': {
    foundedYear: 2018,
    bio: [
      'Независимый коллектив из Екатеринбурга. Группа соединяет гитарный инди-рок с плотным звуком альтернативной сцены и записывает песни о городе, его окраинах и людях.',
      'Первые записи участники сделали на репетиции. Позднее коллектив выпустил два студийных альбома и несколько синглов. В живых выступлениях музыканты оставляют место для импровизации и расширенных инструментальных партий.',
    ],
    releases: demoReleases,
    tracks: demoSongs.map(([title, durationSeconds, releaseId], index) => ({
      id: `track-${index + 1}`,
      title,
      durationSeconds,
      releaseId,
      previewUrl: `/artists/previews/${index + 1}`,
    })),
  },
  'demo-band-02': {
    ...demoSingle('Последний рейс', 25, nightCover),
    foundedYear: 2020,
    bio: [
      'Екатеринбургское трио на стыке постпанка и гаражного рока. В основе песен — бас, ритм-машина и живые гитары.',
    ],
  },
  'demo-band-03': demoSingle('Поворот', 26, cloudsCover),
  'demo-solo-01': {
    ...demoSingle('Садовое кольцо', 27, towerCover),
    bio: [
      'Сольный проект из Москвы с гитарными аранжировками и камерным вокалом.',
    ],
  },
  'demo-solo-02': {
    releases: [],
    tracks: [],
    bio: ['Сольный гитарный проект из Коломны.'],
  },
  'demo-solo-03': demoSingle('Через лес', 28, forestCover),
}
