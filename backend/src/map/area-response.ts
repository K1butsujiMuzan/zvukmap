import type { Prisma } from '../generated/prisma/client.js';
import type { AreaKind, AreaReference, AreaResponse } from './map.dto.js';

export const areaSelect = {
  id: true,
  kind: true,
  mapId: true,
  name: true,
  latitude: true,
  longitude: true,
  country: { select: { mapId: true } },
  region: { select: { mapId: true } },
} satisfies Prisma.GeoAreaSelect;

type Area = Prisma.GeoAreaGetPayload<{ select: typeof areaSelect }>;

export function areaResponse(area: Area): AreaResponse {
  const kind = area.kind.toLowerCase() as AreaKind;
  const countryCode = area.country?.mapId ?? area.mapId;
  const parent: AreaReference | null = area.region
    ? { kind: 'region', id: area.region.mapId }
    : area.country
      ? { kind: 'country', id: area.country.mapId }
      : null;
  return {
    id: area.mapId,
    name: area.name,
    kind,
    countryCode,
    ...(area.region && { regionId: area.region.mapId }),
    parent,
    coordinates:
      area.longitude === null || area.latitude === null
        ? null
        : [area.longitude, area.latitude],
  };
}
