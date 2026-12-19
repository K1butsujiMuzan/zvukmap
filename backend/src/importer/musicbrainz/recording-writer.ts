import type { Tx } from '../session.js';
import { sourceCode } from './catalog.js';
import { maxFacts } from './recording.js';

export type RecordingFact = {
  mbid: string;
  title: string;
  duration: number | null;
  artists: number[];
  isrcs: string[];
};
type Result = {
  mbid: string;
  id: number;
  added: boolean;
  changed: boolean;
  credits: number;
  codes: number;
  title: string;
  duration: number | null;
};

// The caller owns selection and the transaction. Only direct recording facts belong here.
export async function writeRecordings(
  tx: Tx,
  rows: RecordingFact[],
  observedAt: Date,
) {
  const ids = new Map<string, number>();
  const conflicts: { index: number; field: 'title' | 'duration' }[] = [];
  const stats = {
    inserted: 0,
    updated: 0,
    repeated: 0,
    creditsInserted: 0,
    isrcInserted: 0,
  };
  if (!rows.length) return { ids, conflicts, stats };
  const groups = new Map<string, RecordingFact>();
  let facts = 0;
  for (const row of rows) {
    facts += row.artists.length + row.isrcs.length;
    if (rows.length > 500 || facts > maxFacts)
      throw new Error('RECORDING_BATCH_TOO_LARGE');
    const old = groups.get(row.mbid);
    if (!old)
      groups.set(row.mbid, {
        ...row,
        artists: [...row.artists],
        isrcs: [...row.isrcs],
      });
    else {
      old.duration ??= row.duration;
      old.artists.push(...row.artists);
      old.isrcs.push(...row.isrcs);
    }
  }
  const payload = JSON.stringify(
    [...groups.values()].map((r) => ({
      ...r,
      artists: [...new Set(r.artists)],
      isrcs: [...new Set(r.isrcs)],
    })),
  );
  const results = await tx.$queryRaw<Result[]>`
 WITH incoming AS MATERIALIZED (
 SELECT r.*,e.recording_id existing, coalesce(e.recording_id,nextval(pg_get_serial_sequence('recording','id'))::int) id,
 coalesce(b.title,r.title) final_title,coalesce(b.duration_ms,r.duration) final_duration
 FROM jsonb_to_recordset(${payload}::jsonb) r(mbid text,title text,duration int,artists int[],isrcs text[])
 LEFT JOIN recording_external_id e ON e.source_code=${sourceCode} AND e.namespace='recording_mbid' AND e.external_id=r.mbid
 LEFT JOIN recording b ON b.id=e.recording_id
 ), added AS (
 INSERT INTO recording(id,title,duration_ms,source_code,observed_at)
 SELECT id,title,duration,${sourceCode},${observedAt} FROM incoming WHERE existing IS NULL RETURNING id
 ), linked AS (
 INSERT INTO recording_external_id(recording_id,namespace,external_id,method,evidence_ref,confirmed_at,source_code,observed_at)
 SELECT id,'recording_mbid',mbid,'NATIVE_ID','https://musicbrainz.org/recording/'||mbid,now(),${sourceCode},${observedAt}
 FROM added JOIN incoming USING(id)
 ), changed AS (
 UPDATE recording b SET duration_ms=i.duration,observed_at=greatest(b.observed_at,${observedAt})
 FROM incoming i WHERE b.id=i.existing AND b.duration_ms IS NULL AND i.duration IS NOT NULL RETURNING b.id
 ), credits AS (
 INSERT INTO recording_artist(recording_id,artist_id,source_code,observed_at)
 SELECT id,unnest(artists),${sourceCode},${observedAt} FROM incoming
 ON CONFLICT DO NOTHING RETURNING recording_id
 ), codes AS (
 INSERT INTO recording_isrc(recording_id,isrc,source_code,observed_at)
 SELECT id,unnest(isrcs),${sourceCode},${observedAt} FROM incoming
 ON CONFLICT DO NOTHING RETURNING recording_id
 )
 SELECT i.mbid,i.id,i.existing IS NULL added,c.id IS NOT NULL changed,
 i.final_title title,i.final_duration duration,coalesce(a.n,0) credits,coalesce(s.n,0) codes
 FROM incoming i LEFT JOIN changed c ON c.id=i.id
 LEFT JOIN (SELECT recording_id,count(*)::int n FROM credits GROUP BY recording_id) a ON a.recording_id=i.id
 LEFT JOIN (SELECT recording_id,count(*)::int n FROM codes GROUP BY recording_id) s ON s.recording_id=i.id`;
  const saved = new Map(results.map((r) => [r.mbid, r]));
  for (const r of results) {
    ids.set(r.mbid, r.id);
    if (r.added) stats.inserted++;
    else if (r.changed || r.credits || r.codes) stats.updated++;
    stats.creditsInserted += r.credits;
    stats.isrcInserted += r.codes;
  }
  stats.repeated = rows.length - stats.inserted - stats.updated;
  rows.forEach((row, index) => {
    const r = saved.get(row.mbid);
    if (!r) throw new Error('MISSING_RECORDING');
    if (row.title !== r.title) conflicts.push({ index, field: 'title' });
    if (row.duration !== null && row.duration !== r.duration)
      conflicts.push({ index, field: 'duration' });
  });
  return { ids, conflicts, stats };
}
