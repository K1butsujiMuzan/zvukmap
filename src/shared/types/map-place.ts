type Place = {
  id: string
  name: string
  countryCode: string
}

export type MapPlace =
  | (Place & { kind: 'country' | 'region' })
  | (Place & { kind: 'city'; regionId?: string })
