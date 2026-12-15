import type { Tx } from '../session.js';
import {
  persist,
  initial as groupInitial,
  type Work,
} from './release-group-batch.js';
import { writeRecordings, type RecordingFact } from './recording-writer.js';
import { maxFacts } from './recording.js';
import type { Edition } from './release.js';
import { chunks, type Lookup } from './release-match.js';

export const totals = {
  inserted: 0,
  updated: 0,
  repeated: 0,
  groupsInserted: 0,
  groupsUpdated: 0,
  groupsReused: 0,
  groupCredits: 0,
  releaseCredits: 0,
  recordingsInserted: 0,
  recordingsUpdated: 0,
  recordingsReused: 0,
  recordingCredits: 0,
  isrcAdded: 0,
  tracksInserted: 0,
  tracksUpdated: 0,
  tracksRepeated: 0,
  recordingConflicts: 0,
  releaseConflicts: 0,
  groupTitleConflicts: 0,
  missingGroup: 0,
};
export async function writeEditions(
  tx: Tx,
  rows: Edition[],
  db: Lookup,
  at: Date,
  c: typeof totals,
) {
  if (!rows.length) return;
  const groups = new Map<string, Work>();
  for (const r of rows) {
    const g = r.group;
    if (!g) {
      c.missingGroup++;
      continue;
    }
    const title = db.knownGroups.get(g.mbid)?.title ?? g.title;
    if (!title) {
      c.missingGroup++;
      continue;
    }
    const work = groups.get(g.mbid) ?? {
      mbid: g.mbid,
      title,
      year: g.year,
      kind: g.kind,
      artists: new Set<number>(),
    };
    if (g.title && g.title !== work.title) c.groupTitleConflicts++;
    work.year ??= g.year;
    work.kind ??= g.kind;
    for (const a of db.artistIds(g.credits)) work.artists.add(a);
    groups.set(g.mbid, work);
  }
  const stats = { ...groupInitial };
  await persist(tx, groups, at, stats, true);
  c.groupsInserted += stats.inserted;
  c.groupsUpdated += stats.updated;
  c.groupsReused += stats.repeated;
  c.groupCredits += stats.creditsInserted;
  const data = rows.map((r) => {
    const old = db.known.get(r.id);
    if (
      old &&
      (old.title !== r.title ||
        (old.release_year && r.year && old.release_year !== r.year))
    )
      c.releaseConflicts++;
    return {
      mbid: r.id,
      title: r.title,
      year: r.year,
      gid: r.group?.mbid,
      artists: db.artistIds(r.credits),
    };
  });
  const saved = await tx.$queryRaw<
    {
      id: number;
      mbid: string;
      added: boolean;
      changed: boolean;
      credits: number;
    }[]
  >`
 WITH incoming AS MATERIALIZED (
 SELECT i.*,g.release_group_id gid_local,e.release_id existing,coalesce(e.release_id,nextval(pg_get_serial_sequence('release','id'))::int) id
 FROM jsonb_to_recordset(${JSON.stringify(data)}::jsonb) i(mbid text,title text,year smallint,gid text,artists int[])
 LEFT JOIN release_group_external_id g ON g.external_id=i.gid AND g.source_code='musicbrainz' AND g.namespace='release_group_mbid'
 LEFT JOIN release_external_id e ON e.external_id=i.mbid AND e.source_code='musicbrainz' AND e.namespace='release_mbid'
 ), added AS (
 INSERT INTO release(id,title,group_id,release_year,source_code,observed_at)
 SELECT id,title,gid_local,year,'musicbrainz',${at} FROM incoming WHERE existing IS NULL RETURNING id
 ), linked AS (
 INSERT INTO release_external_id(release_id,namespace,external_id,method,evidence_ref,confirmed_at,source_code,observed_at)
 SELECT id,'release_mbid',mbid,'NATIVE_ID','https://musicbrainz.org/release/'||mbid,now(),'musicbrainz',${at}
 FROM added JOIN incoming USING(id) RETURNING release_id
 ), changed AS (
 UPDATE release r SET group_id=coalesce(r.group_id,i.gid_local),release_year=coalesce(r.release_year,i.year),observed_at=greatest(r.observed_at,${at})
 FROM incoming i WHERE r.id=i.existing AND ((r.group_id IS NULL AND i.gid_local IS NOT NULL) OR (r.release_year IS NULL AND i.year IS NOT NULL)) RETURNING r.id
 ), credits AS (
 INSERT INTO release_artist(release_id,artist_id,source_code,observed_at)
 SELECT id,unnest(artists),'musicbrainz',${at} FROM incoming ON CONFLICT DO NOTHING RETURNING release_id
 )
 SELECT i.id,i.mbid,i.existing IS NULL added,ch.id IS NOT NULL changed,coalesce(cr.n,0) credits
 FROM incoming i LEFT JOIN changed ch USING(id) LEFT JOIN (SELECT release_id,count(*)::int n FROM credits GROUP BY release_id) cr ON cr.release_id=i.id`;
  const ids = new Map(saved.map((x) => [x.mbid, x.id]));
  if (ids.size !== rows.length) throw new Error('MISSING_RELEASE');
  for (const x of saved) {
    c[x.added ? 'inserted' : x.changed ? 'updated' : 'repeated']++;
    c.releaseCredits += x.credits;
  }
  const recordings = new Map<string, number>();
  let block: RecordingFact[] = [],
    facts = 0;
  async function flush() {
    const result = await writeRecordings(tx, block, at);
    for (const [key, id] of result.ids) recordings.set(key, id);
    c.recordingsInserted += result.stats.inserted;
    c.recordingsUpdated += result.stats.updated;
    c.recordingsReused += result.stats.repeated;
    c.recordingCredits += result.stats.creditsInserted;
    c.isrcAdded += result.stats.isrcInserted;
    c.recordingConflicts += result.conflicts.length;
    block = [];
    facts = 0;
  }
  for (const r of rows)
    for (const t of r.tracks) {
      const { mbid, duration, credits, isrcs } = t.rec;
      const title = t.rec.title ?? db.knownRecs.get(mbid)?.title;
      if (!title) throw new Error('MISSING_RECORDING');
      const artists = db.artistIds(credits),
        n = artists.length + isrcs.length;
      if (block.length === 500 || facts + n > maxFacts) await flush();
      block.push({ mbid, title, duration, artists, isrcs });
      facts += n;
    }
  await flush();
  const positions = rows.flatMap((r) =>
    r.tracks.map(({ rec, ...t }) => ({
      ...t,
      rid: ids.get(r.id),
      cid: recordings.get(rec.mbid),
    })),
  );
  for (const part of chunks(positions)) {
    const [result] = await tx.$queryRaw<{ added: number; changed: number }[]>`
 WITH input AS (SELECT * FROM jsonb_to_recordset(${JSON.stringify(part)}::jsonb)
 i(rid int,medium int,position int,cid int,track uuid,number text,title text,duration int)),
 added AS (
 INSERT INTO release_track(release_id,medium_position,track_position,recording_id,mb_track_id,display_number,title,duration_ms,source_code,observed_at)
 SELECT rid,medium,position,cid,track,number,title,duration,'musicbrainz',${at} FROM input
 WHERE NOT EXISTS(SELECT FROM release_track WHERE (release_id,medium_position,track_position)=(rid,medium,position)) RETURNING release_id
 ), changed AS (
 UPDATE release_track t SET mb_track_id=coalesce(t.mb_track_id,i.track),display_number=coalesce(t.display_number,i.number),
 title=coalesce(t.title,i.title),duration_ms=coalesce(t.duration_ms,i.duration),observed_at=greatest(t.observed_at,${at})
 FROM input i WHERE (release_id,medium_position,track_position,recording_id)=(rid,medium,position,cid)
 AND ((t.mb_track_id IS NULL AND i.track IS NOT NULL) OR (t.display_number IS NULL AND i.number IS NOT NULL)
 OR (t.title IS NULL AND i.title IS NOT NULL) OR (t.duration_ms IS NULL AND i.duration IS NOT NULL)) RETURNING release_id
 ) SELECT (SELECT count(*)::int FROM added) added,(SELECT count(*)::int FROM changed) changed`;
    c.tracksInserted += result.added;
    c.tracksUpdated += result.changed;
    c.tracksRepeated += part.length - result.added - result.changed;
  }
}
