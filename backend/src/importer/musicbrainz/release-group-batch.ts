import type { Tx } from '../session.js';
import { sourceCode, specialPurposeMbids } from './catalog.js';
import { checkpoint } from './run.js';
import { type GroupRow, various } from './release-group.js';

export const initial = {
  processed: 0,
  selected: 0,
  inserted: 0,
  updated: 0,
  repeated: 0,
  invalid: 0,
  invalidDates: 0,
  compilations: 0,
  unknownTypes: 0,
  withoutLocalArtists: 0,
  countryFiltered: 0,
  creditsRead: 0,
  creditsInserted: 0,
  creditsExisting: 0,
  duplicateCredits: 0,
  missingArtistCredits: 0,
  specialPurposeCredits: 0,
  variousArtistsCredits: 0,
  batches: 0,
};
type Counters = typeof initial;
type Work = {
  mbid: string;
  title: string;
  kind: string | null;
  year: number | null;
  artists: Set<number>;
};

async function matchArtists(tx: Tx, rows: GroupRow[], countries: string[]) {
  const ids = new Set<string>();
  for (const row of rows)
    if (!row.error)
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

async function persist(
  tx: Tx,
  groups: Map<string, Work>,
  observedAt: Date,
  c: Counters,
) {
  if (!groups.size) return;
  const payload = JSON.stringify(
    [...groups.values()].map(({ artists, ...g }) => ({
      ...g,
      artists: [...artists],
    })),
  );
  // Allocate IDs only for unseen MBIDs. A conflicting external key rolls back the entire batch.
  const [result] = await tx.$queryRaw<
    { added: number; changed: number; credits: number }[]
  >`
    WITH incoming AS MATERIALIZED (
      SELECT r.*,e.release_group_id existing,coalesce(e.release_group_id,
      nextval(pg_get_serial_sequence('release_group','id'))::int) id
      FROM jsonb_to_recordset(${payload}::jsonb) r(mbid text,title text,kind text,year smallint,artists int[])
      LEFT JOIN release_group_external_id e ON e.source_code=${sourceCode}
      AND e.namespace='release_group_mbid' AND e.external_id=r.mbid
    ), added AS (
      INSERT INTO release_group(id,title,kind,first_release_year,source_code,observed_at)
      SELECT id,title,kind,year,${sourceCode},${observedAt} FROM incoming WHERE existing IS NULL RETURNING id
    ), linked AS (
      INSERT INTO release_group_external_id(release_group_id,namespace,external_id,method,evidence_ref,confirmed_at,source_code,observed_at)
      SELECT a.id,'release_group_mbid',i.mbid,'NATIVE_ID','https://musicbrainz.org/release-group/'||i.mbid,now(),${sourceCode},${observedAt}
      FROM added a JOIN incoming i USING(id) RETURNING release_group_id
    ), changed AS (
      UPDATE release_group g SET title=i.title,kind=coalesce(i.kind,g.kind),
      first_release_year=coalesce(i.year,g.first_release_year),observed_at=${observedAt}
      FROM incoming i WHERE g.id=i.existing AND g.source_code=${sourceCode} AND g.observed_at<${observedAt}
      RETURNING g.id
    ), credits AS (
      INSERT INTO release_group_artist(release_group_id,artist_id,source_code,observed_at)
      SELECT id,unnest(artists),${sourceCode},${observedAt} FROM incoming
      ON CONFLICT DO NOTHING RETURNING artist_id
    )
    SELECT (SELECT count(*)::int FROM linked) added,(SELECT count(*)::int FROM changed) changed,
      (SELECT count(*)::int FROM credits) credits`;
  c.inserted += result.added;
  c.updated += result.changed;
  c.repeated += groups.size - result.added - result.changed;
  c.creditsInserted += result.credits;
  c.creditsExisting +=
    [...groups.values()].reduce((n, g) => n + g.artists.size, 0) -
    result.credits;
}

const sampleLimit = 5;
export async function saveGroups(
  tx: Tx,
  runId: number,
  previous: Counters,
  rows: GroupRow[],
  params: { countries: string[]; limit: number | null; observedAt: string },
) {
  const c = { ...previous, batches: previous.batches + 1 };
  const local = await matchArtists(tx, rows, params.countries);
  const groups = new Map<string, Work>();
  const now = new Date();
  const issues: {
    runId: number;
    scopeOrdinal: number;
    itemKey: string;
    stage: string;
    code: string;
    details: {
      line: number;
      mbid: string | null;
      artist: string | null;
      field: string | null;
    };
    firstSeenAt: Date;
    lastSeenAt: Date;
  }[] = [];
  for (const row of rows) {
    if (c.selected === params.limit) break;
    c.processed++;
    function issue(
      code: string,
      ordinal = 1,
      artist: string | null = null,
      field: string | null = null,
    ) {
      if (ordinal > sampleLimit) return;
      issues.push({
        runId,
        scopeOrdinal: 1,
        itemKey: c.processed + ':' + ordinal,
        stage: 'RELEASE_GROUP',
        code,
        details: { line: c.processed, mbid: row.mbid ?? null, artist, field },
        firstSeenAt: now,
        lastSeenAt: now,
      });
    }
    if (row.error) {
      c.invalid++;
      issue(row.error, 1, null, row.field ?? null);
      continue;
    }
    if (row.badDate) {
      c.invalidDates++;
      issue('INVALID_FIRST_RELEASE_DATE');
    }
    if (row.compilation) c.compilations++;
    if (!row.kind) c.unknownTypes++;
    const artists = new Set<number>();
    let eligible = false;
    for (const mbid of row.credits) {
      c.creditsRead++;
      if (specialPurposeMbids.has(mbid)) {
        if (mbid === various) c.variousArtistsCredits++;
        issue('SPECIAL_PURPOSE_ARTIST', ++c.specialPurposeCredits, mbid);
        continue;
      }
      const match = local.get(mbid);
      if (!match) {
        issue('MISSING_ARTIST', ++c.missingArtistCredits, mbid);
        continue;
      }
      if (artists.has(match.id)) c.duplicateCredits++;
      artists.add(match.id);
      eligible ||= match.eligible;
    }
    if (!artists.size) {
      issue('NO_LOCAL_ARTISTS', ++c.withoutLocalArtists);
      continue;
    }
    if (!eligible) {
      issue('COUNTRY_FILTERED', ++c.countryFiltered);
      continue;
    }
    c.selected++;
    const old = groups.get(row.mbid);
    if (old) {
      c.repeated++;
      old.kind ??= row.kind;
      old.year ??= row.year;
      for (const id of artists) {
        if (old.artists.has(id)) c.duplicateCredits++;
        old.artists.add(id);
      }
    } else
      groups.set(row.mbid, {
        mbid: row.mbid,
        title: row.title,
        kind: row.kind,
        year: row.year,
        artists,
      });
  }
  await persist(tx, groups, new Date(params.observedAt), c);
  if (issues.length) await tx.importIssue.createMany({ data: issues });
  await checkpoint(tx, runId, c, 'RUNNING', null);
  return c;
}
