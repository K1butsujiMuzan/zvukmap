import type { Artist, MusicCatalog } from '@/shared/types/music-catalog'

const rock = { id: 'rock', name: 'Рок' }
const garageRock = { id: 'garage-rock', name: 'Гаражный рок' }
const heavyMetal = { id: 'heavy-metal', name: 'Хеви-метал' }

const artists: readonly Artist[] = [
  {
    id: 'aria',
    name: 'Ария',
    genres: [heavyMetal],
    origin: {
      cityName: 'Москва',
      cityId: '1159151585',
      regionId: 'RU-MOW',
      countryCode: 'RUS',
    },
    listenUrl: 'https://my.mail.ru/music/artists/%D0%90%D1%80%D0%B8%D1%8F/top',
    profileUrl: 'https://aria.ru/',
  },
  {
    id: 'daite-tank',
    name: 'Дайте танк (!)',
    genres: [garageRock, rock],
    origin: {
      cityName: 'Коломна',
      cityId: '1159128643',
      regionId: 'RU-MOS',
      countryCode: 'RUS',
    },
    listenUrl: 'https://daitetank.bandcamp.com/',
    profileUrl: 'https://i-m-i.ru/profiles/dayte-tank',
  },
  {
    id: 'mumiy-troll',
    name: 'Мумий Тролль',
    genres: [rock],
    origin: {
      cityName: 'Владивосток',
      cityId: '1159150739',
      regionId: 'RU-PRI',
      countryCode: 'RUS',
    },
    listenUrl: 'https://music.apple.com/us/artist/mumiy-troll/268782751',
    profileUrl: 'https://mumiytroll.com/',
  },
  {
    id: 'the-beatles',
    name: 'The Beatles',
    genres: [rock],
    origin: {
      cityName: 'Ливерпуль',
      cityId: '1159146371',
      regionId: 'GBR-5668',
      countryCode: 'GBR',
    },
    listenUrl: 'https://music.apple.com/gb/artist/136975',
    profileUrl: 'https://www.thebeatles.com/',
  },
]

export const mockCatalog: MusicCatalog = {
  genres: [rock, garageRock, heavyMetal],
  artists,
}
