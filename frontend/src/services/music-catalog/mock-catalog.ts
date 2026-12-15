import type { Artist, MusicCatalog } from '@/shared/types/music-catalog'

const rock = { id: 'rock', name: 'Рок' }
const garageRock = { id: 'garage-rock', name: 'Гаражный рок' }
const heavyMetal = { id: 'heavy-metal', name: 'Хеви-метал' }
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

const artists: readonly Artist[] = [
  {
    id: 'aria',
    name: 'Ария',
    kind: 'group',
    genres: [heavyMetal],
    origin: moscow,
    hasCompositions: true,
    listenUrl: 'https://my.mail.ru/music/artists/%D0%90%D1%80%D0%B8%D1%8F/top',
    profileUrl: 'https://aria.ru/',
  },
  {
    id: 'daite-tank',
    name: 'Дайте танк (!)',
    kind: 'group',
    genres: [garageRock, rock],
    origin: kolomna,
    hasCompositions: true,
    listenUrl: 'https://daitetank.bandcamp.com/',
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
    profileUrl: 'https://www.thebeatles.com/',
  },
  {
    id: 'demo-solo-01',
    name: 'Демо-исполнитель 01',
    kind: 'solo',
    genres: [rock],
    origin: moscow,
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
    hasSocialLinks: true,
  },
]

export const mockCatalog: MusicCatalog = {
  genres: [rock, garageRock, heavyMetal],
  artists,
}
