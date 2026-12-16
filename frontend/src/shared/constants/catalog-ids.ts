const artistIds: Readonly<Record<string, string>> = {
  aria: '122',
  'daite-tank': '9318',
  'mumiy-troll': '98',
  'the-beatles': '24635',
}

const genreIds: Readonly<Record<string, string>> = {
  rock: 'mb:genre:0e3fc579-2d24-4f20-9dae-736e1ec78798',
  'garage-rock': 'mb:genre:b7bb11c3-bb83-4047-af65-1e8aba89039f',
  'heavy-metal': 'mb:genre:a6719055-99c4-47eb-beaa-71081f2376f9',
  'indie-rock': 'mb:genre:ccd19ebf-052c-4afe-8ad9-fbb0a73f94a7',
  'alternative-rock': 'mb:genre:ceeaa283-5d7b-4202-8d1d-e25d116b2a18',
  'post-punk': 'mb:genre:f6d8cadd-6a5e-4ec9-9c2b-996b5332a639',
}

export function catalogArtistId(id: string) {
  return Object.hasOwn(artistIds, id) ? artistIds[id] : id
}

export function catalogGenreId(id?: string) {
  return id && Object.hasOwn(genreIds, id) ? genreIds[id] : id
}
