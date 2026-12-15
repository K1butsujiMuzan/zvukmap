export type MusicGenre = {
  id: string
  name: string
}

export type Artist = {
  id: string
  name: string
  genres: readonly MusicGenre[]
  origin: {
    cityName: string
    cityId: string
    regionId: string
    countryCode: string
  }
  listenUrl: string
  profileUrl: string
}

export type MusicCatalog = {
  artists: readonly Artist[]
  genres: readonly MusicGenre[]
}
