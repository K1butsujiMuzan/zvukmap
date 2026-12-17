import type { CatalogArtist } from '@/shared/types/live-catalog'
import type { ArtistFilters } from '@/shared/types/music-catalog'

export function hasArtistFilters(filters: ArtistFilters) {
  return Object.values(filters).some(Boolean)
}

export function hasAvailabilityFilters(filters: ArtistFilters) {
  return ARTIST_AVAILABILITY_FILTERS.some(({ key }) => filters[key])
}

export function filterArtists<Performer extends CatalogArtist>(
  artists: readonly Performer[],
  filters: ArtistFilters
) {
  if (!hasArtistFilters(filters)) {
    return artists
  }

  return artists.filter(
    (artist) =>
      (!filters.genreId ||
        artist.genres.some(({ id }) => id === filters.genreId)) &&
      (!filters.countryCode ||
        artist.origin?.countryCode === filters.countryCode) &&
      (!filters.regionId || artist.origin?.regionId === filters.regionId) &&
      (!filters.cityId || artist.origin?.cityId === filters.cityId) &&
      (!filters.kind || artist.kind === filters.kind) &&
      (!filters.hasCompositions || artist.hasCompositions) &&
      (!filters.hasMusicLinks || artist.listenUrl) &&
      (!filters.hasSocialLinks ||
        artist.hasSocialLinks ||
        artist.socialLinks?.length) &&
      (!filters.hasProfessionalContacts ||
        artist.hasProfessionalContacts ||
        artist.professionalContacts?.length)
  )
}
import { ARTIST_AVAILABILITY_FILTERS } from '@/shared/constants/artist-filters'
