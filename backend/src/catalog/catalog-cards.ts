import { Prisma } from '../generated/prisma/client.js';
import type { CatalogArtist } from './catalog.dto.js';
import { catalogLinkKinds, catalogLinkLimit } from './catalog.dto.js';
import type { CatalogListArtist } from './catalog.dto.js';
import { publicArtistLinks } from './catalog-presence.js';
import type { ArtistRow } from './catalog-sql.js';
import { isPublicHttps } from './public-resource.js';

type ArtistFact<T> = T & { artistId: number };
type Geography = CatalogArtist['geography'][number];
type Metric = CatalogArtist['popularity'][number];

export function catalogGenres(tx: Prisma.TransactionClient, ids: number[]) {
  return tx.$queryRaw<ArtistFact<CatalogArtist['genres'][number]>[]>(Prisma.sql`
    SELECT DISTINCT ag.artist_id AS "artistId", g.code AS id, g.name
    FROM artist_genre ag
    JOIN genre_term gt ON (gt.source_code, gt.term_key) = (ag.source_code, ag.term_key)
    JOIN genre g ON g.id = gt.genre_id
    WHERE ag.artist_id = ANY(${ids}::integer[])
    ORDER BY ag.artist_id, g.code, g.name
  `);
}

export async function catalogFacts(
  tx: Prisma.TransactionClient,
  artists: readonly Pick<ArtistRow, 'id' | 'name' | 'kind'>[],
): Promise<Omit<CatalogArtist, 'imageUrl' | 'imageAttribution'>[]> {
  if (!artists.length) return [];
  const ids = artists.map(({ id }) => id);
  const cards = new Map<
    number,
    Omit<CatalogArtist, 'imageUrl' | 'imageAttribution'>
  >(
    artists.map(({ id, name, kind }) => [
      id,
      {
        id: String(id),
        name,
        kind,
        genres: [],
        geography: [],
        popularity: [],
      },
    ]),
  );
  const [genres, geography, popularity] = await Promise.all([
    catalogGenres(tx, ids),
    tx.$queryRaw<
      ArtistFact<Omit<Geography, 'area'> & Geography['area']>[]
    >(Prisma.sql`
      SELECT DISTINCT links.artist_id AS "artistId", links.kind AS type,
        lower(area.kind) AS kind, area.map_id AS id, area.name,
        CASE WHEN area.kind = 'COUNTRY' THEN area.map_id ELSE country.map_id END AS "countryCode",
        region.map_id AS "regionId"
      FROM artist_geo links
      JOIN geo_area area ON area.id = links.area_id
      LEFT JOIN geo_area country ON country.id = area.country_id
      LEFT JOIN geo_area region ON region.id = area.region_id
      WHERE links.artist_id = ANY(${ids}::integer[])
      ORDER BY "artistId", kind, id, type
    `),
    tx.$queryRaw<
      ArtistFact<
        Omit<Metric, 'measuredAt' | 'observedAt'> & {
          measuredAt: Date | null;
          observedAt: Date;
        }
      >[]
    >(Prisma.sql`
      SELECT artist_id AS "artistId", source_code AS "sourceCode",
        platform, metric_code AS "metricCode", value::text AS value,
        measured_at AS "measuredAt", observed_at AS "observedAt"
      FROM artist_popularity
      WHERE artist_id = ANY(${ids}::integer[])
      ORDER BY artist_id, source_code, platform, metric_code
    `),
  ]);
  for (const { artistId, ...genre } of genres) {
    cards.get(artistId)?.genres.push(genre);
  }
  for (const { artistId, type, ...area } of geography) {
    cards.get(artistId)?.geography.push({ type, area });
  }
  for (const { artistId, measuredAt, observedAt, ...metric } of popularity) {
    cards.get(artistId)?.popularity.push({
      ...metric,
      measuredAt: measuredAt?.toISOString() ?? null,
      observedAt: observedAt.toISOString(),
    });
  }
  return [...cards.values()];
}

export const attributionSelect = {
  author: true,
  filePageUrl: true,
  licenseName: true,
  rightsRef: true,
  attributionText: true,
} as const;
export function attribution({
  author,
  filePageUrl,
  licenseName,
  rightsRef,
  attributionText,
}: Prisma.ArtistResourceGetPayload<{ select: typeof attributionSelect }>) {
  return author &&
    filePageUrl &&
    isPublicHttps(filePageUrl) &&
    licenseName &&
    rightsRef &&
    isPublicHttps(rightsRef) &&
    attributionText
    ? {
        author,
        filePageUrl,
        licenseName,
        licenseUrl: rightsRef,
        attributionText,
      }
    : null;
}

export async function catalogCards(
  tx: Prisma.TransactionClient,
  artists: readonly ArtistRow[],
): Promise<CatalogListArtist[]> {
  if (!artists.length) return [];
  const ids = artists.map(({ id }) => id);
  // Keep the raw query out of Prisma's mixed batch. After transaction
  // expiry the batch can return a non-row result instead of rejecting here.
  const links = await publicArtistLinks(tx, ids, catalogLinkKinds);
  const [cards, clarifications, images] = await Promise.all([
    catalogFacts(tx, artists),
    tx.artist.findMany({
      where: { id: { in: ids } },
      select: { id: true, disambiguation: true },
    }),
    tx.artistResource.findMany({
      where: { artistId: { in: ids }, kind: 'IMAGE' },
      select: { artistId: true, uri: true, ...attributionSelect },
      orderBy: [{ artistId: 'asc' }, { sourceCode: 'asc' }, { uri: 'asc' }],
    }),
  ]);
  const disambiguations = new Map(
    clarifications.map(({ id, disambiguation }) => [id, disambiguation]),
  );
  const selected = new Map<string, (typeof images)[number]>();
  for (const image of images) {
    const id = String(image.artistId);
    if (!selected.has(id) && isPublicHttps(image.uri)) selected.set(id, image);
  }
  return cards.map((card) => {
    const artistId = Number(card.id);
    const image = selected.get(card.id);
    const artistLinks = links.get(artistId) ?? [];
    return {
      ...card,
      disambiguation: disambiguations.get(artistId) ?? null,
      imageUrl: image?.uri ?? null,
      imageAttribution: image ? attribution(image) : null,
      links: catalogLinkKinds.flatMap((kind) =>
        artistLinks
          .filter((link) => link.kind === kind)
          .slice(0, catalogLinkLimit),
      ),
    };
  });
}
