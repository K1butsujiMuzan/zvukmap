import type { MapPlace } from '@/shared/types/map-place'

export type Artist = {
  id: string
  name: string
  genre: string
  origin: {
    cityName: string
    cityId: string
    regionId: string
    countryCode: string
  }
  listenUrl: string
  profileUrl: string
}

export const artists: readonly Artist[] = [
  {
    id: 'aria',
    name: 'Ария',
    genre: 'Хеви-метал',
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
    genre: 'Гаражный рок',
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
    genre: 'Рок',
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
    genre: 'Рок',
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

export const citiesWithArtists = new Set(
  artists.map(({ origin }) => origin.cityId)
)

export function getArtists(place: MapPlace) {
  switch (place.kind) {
    case 'city':
      return artists.filter(({ origin }) => origin.cityId === place.id)
    case 'region':
      return artists.filter(({ origin }) => origin.regionId === place.id)
    case 'country':
      return artists.filter(
        ({ origin }) => origin.countryCode === place.countryCode
      )
  }
}
