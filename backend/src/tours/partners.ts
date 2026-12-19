import { catalogGenres } from '../catalog/catalog-cards.js';
import type { CatalogPosition } from '../catalog/catalog-pagination.js';
import { catalogFiltersSql, resourceMatchSql } from '../catalog/catalog-sql.js';
import type { ArtistRow, CatalogFilters } from '../catalog/catalog-sql.js';
import {
  presenceCount,
  publicArtistLinks,
} from '../catalog/catalog-presence.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  partnerCityLinks,
  partnerGenreLimit,
  partnerLinkLimit,
  partnerResourceKinds,
  primaryCityLinks,
} from './tours.dto.js';
import type { TourPartner } from './tours.dto.js';

export interface PartnerRow extends ArtistRow {
  cityLinkTypes: TourPartner['cityLinkTypes'];
}

function cityLinks(cityId: number) {
  return Prisma.sql`FROM artist_geo
    WHERE area_id = ${cityId} AND kind = ANY(${partnerCityLinks}::text[])`;
}

export function partnerCount(
  cityId: number,
  filters: Omit<CatalogFilters, 'area'>,
): Prisma.Sql {
  return presenceCount(
    Prisma.sql`
    FROM (SELECT DISTINCT artist_id ${cityLinks(cityId)}) city
    JOIN artist a ON a.id = city.artist_id
    WHERE TRUE ${catalogFiltersSql({ ...filters, area: undefined })}
  `,
    filters.resources,
  );
}

export function partnerPage(
  cityId: number,
  filters: Omit<CatalogFilters, 'area'>,
  after: CatalogPosition | undefined,
  take: number,
): Prisma.Sql {
  const resources = resourceMatchSql(filters.resources);
  return Prisma.sql`
    WITH city_matches AS (
      SELECT artist_id,
        CASE WHEN bool_or(kind = ANY(${primaryCityLinks}::text[])) THEN 0 ELSE 1 END AS tier,
        array_agg(DISTINCT kind ORDER BY kind) AS "cityLinkTypes"
      ${cityLinks(cityId)}
      GROUP BY artist_id
    )
    SELECT a.id, a.name, a.kind, matches.tier::text AS key, matches."cityLinkTypes" ${resources.column}
    FROM city_matches matches JOIN artist a ON a.id = matches.artist_id
    ${resources.join}
    WHERE TRUE
      ${after ? Prisma.sql`AND (matches.tier, a.id) > (${Number(after.key)}, ${after.id})` : Prisma.empty}
      ${catalogFiltersSql({ ...filters, area: undefined })}
      ${resources.where}
    ORDER BY matches.tier, a.id
    LIMIT ${take}
  `;
}

export async function partnerCards(
  tx: Prisma.TransactionClient,
  rows: PartnerRow[],
): Promise<TourPartner[]> {
  if (!rows.length) return [];
  const cards = new Map<number, TourPartner>(
    rows.map(({ id, name, kind, key, cityLinkTypes }) => [
      id,
      {
        id: String(id),
        name,
        kind,
        cityMatch: key === '0' ? 'primary' : 'additional',
        cityLinkTypes,
        genres: [],
        links: [],
      },
    ]),
  );
  const ids = [...cards.keys()];
  const [genres, resources] = await Promise.all([
    catalogGenres(tx, ids),
    publicArtistLinks(tx, ids, partnerResourceKinds),
  ]);
  for (const { artistId, ...genre } of genres) {
    const card = cards.get(artistId);
    if (card && card.genres.length < partnerGenreLimit) card.genres.push(genre);
  }
  for (const [artistId, links] of resources) {
    const card = cards.get(artistId);
    if (card) {
      card.links = partnerResourceKinds.flatMap((kind) =>
        links.filter((link) => link.kind === kind).slice(0, partnerLinkLimit),
      );
    }
  }
  return [...cards.values()];
}
