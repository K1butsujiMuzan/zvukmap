import type { Tx } from '../session.js';
import { sourceCode, specialPurposeMbids } from './catalog.js';
export async function matchArtists(
  tx: Tx,
  rows: { credits?: string[] }[],
  countries: string[],
) {
  const ids = new Set<string>();
  for (const row of rows)
    if (row.credits)
      for (const id of row.credits)
        if (!specialPurposeMbids.has(id)) ids.add(id);
  const matches = await tx.$queryRaw<
    { mbid: string; id: number; eligible: boolean }[]
  >`
    SELECT e.external_id mbid,e.artist_id id,
      CASE WHEN ${countries.length}::int=0 THEN true ELSE EXISTS(
      SELECT FROM artist_geo ag JOIN geo_area a ON a.id=ag.area_id
      JOIN geo_area country ON country.id=coalesce(a.country_id,a.id)
      WHERE ag.artist_id=e.artist_id AND country.kind='COUNTRY'
      AND country.iso_alpha2=ANY(${countries}::text[])) END eligible
      FROM artist_external_id e WHERE e.source_code=${sourceCode} AND e.namespace='artist_mbid'
      AND e.external_id=ANY(${[...ids]}::text[])`;
  return new Map(matches.map((m) => [m.mbid, m]));
}
