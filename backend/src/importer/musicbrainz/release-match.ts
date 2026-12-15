import type { Tx } from '../session.js';
import { matchArtists } from './match-artists.js';
import type { Edition } from './release.js';

export function* chunks<T>(rows: T[], size = 1000) {
  for (let i = 0; i < rows.length; i += size) yield rows.slice(i, i + size);
}
type Existing = {
  mbid: string;
  id: number;
  eligible: boolean;
  local: boolean;
  title: string;
};
type Position = {
  release_id: number;
  medium_position: number;
  track_position: number;
  mb_track_id: string | null;
  recording_id: number;
};
function slot(release: number, medium: number, position: number) {
  return [release, medium, position].join('/');
}
export async function lookup(tx: Tx, rows: Edition[], countries: string[]) {
  const credits = new Set<string>(),
    groups = new Set<string>(),
    recs = new Set<string>();

  for (const r of rows) {
    for (const a of r.credits) credits.add(a);
    if (r.group) {
      groups.add(r.group.mbid);
      for (const a of r.group.credits) credits.add(a);
    }
    for (const t of r.tracks) {
      recs.add(t.rec.mbid);
      for (const a of t.rec.credits) credits.add(a);
    }
  }
  const artists = new Map<string, { id: number; eligible: boolean }>();
  for (const ids of chunks([...credits], 4000))
    for (const [k, v] of await matchArtists(tx, [{ credits: ids }], countries))
      artists.set(k, v);
  const knownGroups = new Map<string, Existing>(),
    knownRecs = new Map<string, Existing>();
  for (const ids of chunks([...recs], 2000)) {
    const existing = await tx.$queryRaw<(Existing & { grp: boolean })[]>`
 WITH refs AS (
 SELECT false grp,e.external_id mbid,r.id,r.title,a.artist_id FROM recording_external_id e JOIN recording r ON r.id=e.recording_id
 LEFT JOIN recording_artist a ON a.recording_id=r.id
 WHERE e.source_code='musicbrainz' AND e.namespace='recording_mbid' AND e.external_id=ANY(${ids}::text[])
 UNION ALL
 SELECT true,e.external_id,g.id,g.title,a.artist_id FROM release_group_external_id e JOIN release_group g ON g.id=e.release_group_id
 LEFT JOIN release_group_artist a ON a.release_group_id=g.id
 WHERE e.source_code='musicbrainz' AND e.namespace='release_group_mbid' AND e.external_id=ANY(${[...groups]}::text[]))
 SELECT grp,mbid,id,title,bool_or(artist_id IS NOT NULL) AS local,
 bool_or(artist_id IS NOT NULL AND (${!countries.length} OR EXISTS(
 SELECT FROM artist_geo ag JOIN geo_area a ON a.id=ag.area_id JOIN geo_area country ON country.id=coalesce(a.country_id,a.id)
 WHERE ag.artist_id=refs.artist_id AND country.kind='COUNTRY' AND country.iso_alpha2=ANY(${countries}::text[])))) eligible
 FROM refs GROUP BY grp,mbid,id,title`;
    for (const x of existing) (x.grp ? knownGroups : knownRecs).set(x.mbid, x);
    groups.clear();
  }
  const releases = await tx.$queryRaw<
    {
      mbid: string;
      id: number;
      group_id: number | null;
      title: string;
      release_year: number | null;
    }[]
  >`
 SELECT e.external_id mbid,r.id,r.group_id,r.title,r.release_year FROM release_external_id e JOIN release r ON r.id=e.release_id
 WHERE e.source_code='musicbrainz' AND e.namespace='release_mbid' AND e.external_id=ANY(${rows.map((r) => r.id)}::text[])`;
  const known = new Map(releases.map((x) => [x.mbid, x]));
  const positions = new Map<string, Position>(),
    byTrack = new Map<string, Position>();
  const probes = rows.flatMap((r) =>
    r.tracks.map((t) => ({
      rid: known.get(r.id)?.id,
      m: t.medium,
      p: t.position,
      tid: t.track,
    })),
  );
  for (const block of chunks(probes)) {
    const used = await tx.$queryRaw<Position[]>`
 WITH probe AS (SELECT * FROM jsonb_to_recordset(${JSON.stringify(block)}::jsonb) i(rid int,m int,p int,tid uuid))
 SELECT release_id,medium_position,track_position,mb_track_id,recording_id FROM release_track JOIN probe
 ON (release_id,medium_position,track_position)=(rid,m,p)
 UNION ALL SELECT release_id,medium_position,track_position,mb_track_id,recording_id FROM release_track JOIN probe ON mb_track_id=tid`;
    for (const t of used) {
      positions.set(slot(t.release_id, t.medium_position, t.track_position), t);
      if (t.mb_track_id) byTrack.set(t.mb_track_id, t);
    }
  }
  const claimed = new Set<string>(),
    seen = new Set<string>();
  function conflict(r: Edition) {
    const old = known.get(r.id);
    if (seen.has(r.id)) return 'duplicate';
    if (
      old?.group_id &&
      r.group &&
      knownGroups.get(r.group.mbid)?.id !== old.group_id
    )
      return 'groupConflict';
    for (const t of r.tracks) {
      const rec = knownRecs.get(t.rec.mbid);
      if (!t.rec.title && !rec) return 'missingRecording';
      const pos = old && positions.get(slot(old.id, t.medium, t.position));
      if (
        pos &&
        (pos.recording_id !== rec?.id ||
          (pos.mb_track_id && t.track && pos.mb_track_id !== t.track))
      )
        return 'positions';
      if (
        t.track &&
        (claimed.has(t.track) ||
          (byTrack.has(t.track) && pos?.mb_track_id !== t.track))
      )
        return 'positions';
    }
    seen.add(r.id);
    for (const t of r.tracks) if (t.track) claimed.add(t.track);
    return null;
  }
  function reasons(r: Edition, filtered: boolean) {
    const matches = (ids: string[]) =>
      ids.some((k) => (filtered ? artists.get(k)?.eligible : artists.has(k)));
    const group = r.group && knownGroups.get(r.group.mbid);
    return {
      byRelease: matches(r.credits),
      byNestedGroup: !!r.group && matches(r.group.credits),
      byGroup: !!group && (!filtered || group.eligible),
      byRecording: r.tracks.some((t) => matches(t.rec.credits)),
      byStoredRecording: r.tracks.some((t) => {
        const x = knownRecs.get(t.rec.mbid);
        return filtered ? x?.eligible : x?.local;
      }),
    };
  }
  function artistIds(ids: string[]) {
    return [...new Set(ids.flatMap((k) => artists.get(k)?.id ?? []))];
  }
  return { known, knownGroups, knownRecs, conflict, reasons, artistIds };
}
export type Lookup = Awaited<ReturnType<typeof lookup>>;
