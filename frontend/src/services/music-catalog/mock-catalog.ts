import type { Artist, MusicCatalog } from '@/shared/types/music-catalog'

const rock = { id: 'rock', name: 'Рок' }
const garageRock = { id: 'garage-rock', name: 'Гаражный рок' }
const heavyMetal = { id: 'heavy-metal', name: 'Хеви-метал' }
const indieRock = { id: 'indie-rock', name: 'Инди-рок' }
const alternativeRock = { id: 'alternative-rock', name: 'Альтернативный рок' }
const postPunk = { id: 'post-punk', name: 'Постпанк' }
const moscow = {
  cityName: 'Москва',
  cityId: '1159151585',
  regionId: 'RU-MOW',
  regionName: 'Москва',
  countryCode: 'RUS',
}
const kolomna = {
  cityName: 'Коломна',
  cityId: '1159128643',
  regionId: 'RU-MOS',
  regionName: 'Московская область',
  countryCode: 'RUS',
}
const yekaterinburg = {
  cityName: 'Екатеринбург',
  cityId: '1159150701',
  regionId: 'RU-SVE',
  regionName: 'Свердловская область',
  countryCode: 'RUS',
}
const kazan = {
  cityName: 'Казань',
  cityId: '1159150705',
  regionId: 'RU-TA',
  regionName: 'Республика Татарстан',
  countryCode: 'RUS',
}

const artists: readonly Artist[] = [
  {
    id: 'aria',
    name: 'Ария',
    kind: 'group',
    genres: [heavyMetal],
    origin: moscow,
    hasCompositions: true,
    listenUrl: 'https://my.mail.ru/music/artists/%D0%90%D1%80%D0%B8%D1%8F/top',
    listenLabel: 'Музыка Mail.ru',
    profileUrl: 'https://aria.ru/',
    socialLinks: [
      { label: 'VK', url: 'https://vk.com/aria_official' },
      { label: 'Telegram', url: 'https://t.me/ariaru' },
    ],
    professionalContacts: [
      { label: 'Форма связи', url: 'https://aria.ru/contacts' },
    ],
  },
  {
    id: 'daite-tank',
    name: 'Дайте танк (!)',
    kind: 'group',
    genres: [garageRock, rock],
    origin: kolomna,
    hasCompositions: true,
    listenUrl: 'https://daitetank.bandcamp.com/',
    listenLabel: 'Bandcamp',
    profileUrl: 'https://i-m-i.ru/profiles/dayte-tank',
  },
  {
    id: 'mumiy-troll',
    name: 'Мумий Тролль',
    kind: 'group',
    genres: [rock],
    origin: {
      cityName: 'Владивосток',
      cityId: '1159150739',
      regionId: 'RU-PRI',
      regionName: 'Приморский край',
      countryCode: 'RUS',
    },
    hasCompositions: true,
    listenUrl: 'https://music.apple.com/us/artist/mumiy-troll/268782751',
    listenLabel: 'Apple Music',
    profileUrl: 'https://mumiytroll.com/',
  },
  {
    id: 'the-beatles',
    name: 'The Beatles',
    kind: 'group',
    genres: [rock],
    origin: {
      cityName: 'Ливерпуль',
      cityId: '1159146371',
      regionId: 'GBR-5668',
      regionName: 'Мерсисайд',
      countryCode: 'GBR',
    },
    hasCompositions: true,
    listenUrl: 'https://music.apple.com/gb/artist/136975',
    listenLabel: 'Apple Music',
    profileUrl: 'https://www.thebeatles.com/',
  },
  {
    id: 'demo-solo-01',
    name: 'Демо-исполнитель 01',
    kind: 'solo',
    genres: [rock],
    origin: moscow,
    imageUrl: '/images/artists/solo-stage.webp',
    isDemo: true,
    hasCompositions: true,
    hasSocialLinks: true,
    hasProfessionalContacts: true,
  },
  {
    id: 'demo-solo-02',
    name: 'Демо-исполнитель 02',
    kind: 'solo',
    genres: [garageRock, rock],
    origin: kolomna,
    imageUrl: '/images/artists/solo-guitar.webp',
    isDemo: true,
    hasSocialLinks: true,
  },
  {
    id: 'demo-band-01',
    name: 'Исполнитель 01',
    kind: 'group',
    genres: [indieRock, alternativeRock, rock],
    origin: yekaterinburg,
    imageUrl: '/images/artists/band-concrete.webp',
    isDemo: true,
    hasCompositions: true,
  },
  {
    id: 'demo-band-02',
    name: 'Исполнитель 02',
    kind: 'group',
    genres: [postPunk, rock],
    origin: yekaterinburg,
    imageUrl: '/images/artists/band-studio.webp',
    isDemo: true,
    hasCompositions: true,
  },
  {
    id: 'demo-band-03',
    name: 'Исполнитель 03',
    kind: 'group',
    genres: [garageRock, rock],
    origin: kazan,
    isDemo: true,
    hasCompositions: true,
  },
  {
    id: 'demo-solo-03',
    name: 'Исполнитель 04',
    kind: 'solo',
    genres: [indieRock],
    origin: yekaterinburg,
    isDemo: true,
    hasCompositions: true,
  },
]

export const mockCatalog: MusicCatalog = {
  genres: [rock, indieRock, alternativeRock, garageRock, postPunk, heavyMetal],
  artists,
}
