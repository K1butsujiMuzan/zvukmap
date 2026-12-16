import { catalogGenres } from '../catalog/catalog-cards.js';
import type { CatalogPosition } from '../catalog/catalog-pagination.js';
import { catalogFiltersSql } from '../catalog/catalog-sql.js';
import type { ArtistRow, CatalogFilters } from '../catalog/catalog-sql.js';
import { isPublicArtistLink } from '../catalog/public-resource.js';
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

export function partnerPage(
  cityId: number,
  filters: Omit<CatalogFilters, 'area'>,
  after: CatalogPosition | undefined,
  take: number,
): Prisma.Sql {
  return Prisma.sql`
    WITH city_matches AS (
      SELECT artist_id,
        CASE WHEN bool_or(kind = ANY(${primaryCityLinks}::text[])) THEN 0 ELSE 1 END AS tier,
        array_agg(DISTINCT kind ORDER BY kind) AS "cityLinkTypes"
      FROM artist_geo
      WHERE area_id = ${cityId} AND kind = ANY(${partnerCityLinks}::text[])
      GROUP BY artist_id
    )
    SELECT a.id, a.name, a.kind, matches.tier::text AS key, matches."cityLinkTypes"
    FROM city_matches matches JOIN artist a ON a.id = matches.artist_id
    WHERE TRUE
      ${after ? Prisma.sql`AND (matches.tier, a.id) > (${Number(after.key)}, ${after.id})` : Prisma.empty}
      ${catalogFiltersSql({ ...filters, area: undefined })}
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
    tx.$queryRaw<
      (TourPartner['links'][number] & { artistId: number })[]
    >(Prisma.sql`
      SELECT DISTINCT ON (artist_id, kind, uri)
        artist_id AS "artistId", kind, uri, left(label, 256) AS label, source_code AS "sourceCode"
      FROM artist_resource
      WHERE artist_id = ANY(${ids}::integer[])
        AND kind = ANY(${partnerResourceKinds}::text[])
      ORDER BY artist_id, kind, uri, source_code
    `),
  ]);
  for (const { artistId, ...genre } of genres) {
    const card = cards.get(artistId);
    if (card && card.genres.length < partnerGenreLimit) card.genres.push(genre);
  }
  for (const { artistId, ...link } of resources) {
    const card = cards.get(artistId);
    if (
      card &&
      isPublicArtistLink(link.uri, link.kind) &&
      card.links.filter(({ kind }) => kind === link.kind).length <
        partnerLinkLimit
    ) {
      card.links.push(link);
    }
  }
  return [...cards.values()];
}
