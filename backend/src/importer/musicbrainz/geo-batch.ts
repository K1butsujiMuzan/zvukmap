import type { Tx } from '../session.js';
import { sourceCode } from './catalog.js';
import { GeoBatch, initialGeo } from './geography.js';
import { matchArtists } from './match-artists.js';
import type { Matcher } from './matcher.js';
import type { prepare } from './run.js';
import { checkpoint } from './run.js';

export const initial = {
  processed: 0,
  invalidOrFiltered: 0,
  missingArtist: 0,
  duplicates: 0,
  matchedArtists: 0,
  withoutGeography: 0,
  missing: 0,
  ambiguous: 0,
  conflicts: 0,
  processingMs: 0,
  rssPeakMB: 0,
};
export type Counts = typeof initial & Record<string, number>;
export type Row = ReturnType<typeof prepare>;
type Change = {
  artist: number;
  area: number;
  field: string;
  kind: string;
  evidence: string;
  previous: number | null;
};
export type Context = {
  matcher: Matcher;
  verified: Set<string>;
  observedAt: Date;
  manifestHash: string;
};
export class Seen {
  // Dense serial IDs need one bit each. Allocate only the pages encountered.
  private readonly pages = new Map<number, Uint8Array>();
  firstArtist(id: number) {
    const page = id >>> 15;
    let bits = this.pages.get(page);
    if (!bits) {
      bits = new Uint8Array(4096);
      this.pages.set(page, bits);
    }
    const offset = (id >>> 3) & 4095;
    const mask = 1 << (id & 7);
    if (bits[offset] & mask) return false;
    bits[offset] |= mask;
    return true;
  }
  readonly territories = new Set<number>();
}

// A stale comparison must abort the checkpoint, including a concurrent insert.
async function apply(tx: Tx, changes: Change[], observed: Date) {
  if (!changes.length) return;
  const [result] = await tx.$queryRaw<{ total: number }[]>`
 WITH proposed AS (
 SELECT * FROM jsonb_to_recordset(${JSON.stringify(changes)}::jsonb)
 AS v(artist int,area int,field text,kind text,evidence text,previous int)
 ), added AS (
 INSERT INTO artist_geo(artist_id,area_id,evidence_key,kind,evidence_ref,source_code,observed_at)
 SELECT artist,area,field,kind,evidence,${sourceCode},${observed} FROM proposed WHERE previous IS NULL
 ON CONFLICT DO NOTHING RETURNING 1
 ), refined AS (
 UPDATE artist_geo g SET area_id=p.area,evidence_ref=p.evidence,observed_at=${observed}
 FROM proposed p JOIN geo_area a ON a.id=p.area
 WHERE g.artist_id=p.artist AND g.source_code=${sourceCode} AND g.evidence_key=p.field
 AND g.kind=p.kind AND g.area_id=p.previous AND g.observed_at<=${observed}
 AND g.evidence_ref=p.evidence::jsonb->'previous'->>'ref'
 AND g.area_id IN (a.country_id,a.region_id)
 RETURNING 1
 ) SELECT ((SELECT count(*) FROM added)+(SELECT count(*) FROM refined))::int total`;
  if (result.total !== changes.length) throw Error('STALE_GEOGRAPHY');
}
export async function geographyBatch(
  tx: Tx,
  id: number | null,
  ctx: Context,
  seen: Seen,
  rows: Row[],
  before: Counts,
  replay = false,
) {
  const c: Counts = { ...before };
  const { matcher, verified, observedAt } = ctx;
  const matches = await matchArtists(
    tx,
    rows.map((r) => ({ credits: r.mbid ? [r.mbid] : [] })),
    [],
  );
  const batch = new GeoBatch(matcher, observedAt, id ?? 0);
  const stats = { ...initialGeo };
  for (const { result, mbid } of rows) {
    c.processed++;
    if (typeof result === 'string' || !mbid) {
      c.invalidOrFiltered++;
      continue;
    }
    const artist = matches.get(mbid);
    if (!artist) {
      c.missingArtist++;
      continue;
    }
    if (!seen.firstArtist(artist.id)) {
      c.duplicates++;
      continue;
    }
    c.matchedArtists++;
    batch.add(result, artist.id, c.processed, stats, verified);
  }
  c.withoutGeography += stats.withoutGeography;
  c.ambiguous += stats.ambiguous;
  c.conflicts += stats.conflicts;
  c.missing += stats.missing;
  const links = [...batch.proposals()];
  const existing = new Map<
    string,
    { areaId: number; kind: string; observedAt: Date; evidenceRef: string }
  >();
  if (!replay && links.length) {
    const prev = await tx.artistGeo.findMany({
      where: {
        sourceCode,
        artistId: { in: [...new Set(links.map((l) => l.artistId))] },
      },
    });
    for (const r of prev) existing.set(r.artistId + ':' + r.evidenceKey, r);
  }
  const changes: Change[] = [];
  const artists = new Set<string>();
  for (const link of links) {
    const place = matcher.place(link.areaId)!;
    const country = matcher.countryOf(place)!.isoAlpha2!;
    const groups = [
      'world',
      ...(['RU', 'BY', 'KZ'].includes(country) ? [country] : []),
    ];
    const count = (metric: string, groupList = groups) => {
      for (const g of groupList) {
        const key = g + '_' + metric;
        c[key] = (c[key] ?? 0) + 1;
      }
    };
    count('evidence');
    for (const g of groups) artists.add(g + ':' + link.artistId);
    if (!seen.territories.has(place.id)) {
      seen.territories.add(place.id);
      count('unique' + place.kind);
    }
    if (replay) continue;
    const old = existing.get(link.artistId + ':' + link.evidenceKey);
    if (old) {
      const prev = matcher.place(old.areaId)!;
      if (old.kind !== link.kind) {
        count('conflict');
        c.conflicts++;
        continue;
      }
      if (old.areaId === place.id) {
        count('unchanged');
        continue;
      }
      if (prev.countryId === place.id || prev.regionId === place.id) {
        count('morePrecise');
        continue;
      }
      if (place.countryId !== old.areaId && place.regionId !== old.areaId) {
        count('conflict');
        c.conflicts++;
        continue;
      }
      if (old.observedAt > observedAt) {
        count('newer');
        continue;
      }
      count(prev.kind + '_to_' + place.kind);
    } else count('inserted');
    const evidence = JSON.stringify({
      ...(JSON.parse(link.evidenceRef) as Record<string, unknown>),
      manifest: ctx.manifestHash,
      runId: id,
      previous: old
        ? {
            areaId: old.areaId,
            observedAt: old.observedAt,
            ref: old.evidenceRef,
          }
        : null,
    });
    changes.push({
      artist: link.artistId,
      area: place.id,
      field: link.evidenceKey,
      kind: link.kind,
      evidence,
      previous: old?.areaId ?? null,
    });
  }
  for (const a of artists) {
    const key = a.split(':')[0] + '_uniqueArtists';
    c[key] = (c[key] ?? 0) + 1;
  }
  if (id !== null && !replay) {
    await apply(tx, changes, observedAt);
    await checkpoint(tx, id, c, 'RUNNING', null);
  }
  return c;
}
