import type { Tx } from '../session.js';
import { specialPurposeMbids } from './catalog.js';
import { matchArtists } from './match-artists.js';
import type { RecordingRow } from './recording.js';
import { writeRecordings, type RecordingFact } from './recording-writer.js';
import { checkpoint } from './run.js';

export const initial = {
  processed: 0,
  selected: 0,
  inserted: 0,
  updated: 0,
  repeated: 0,
  invalid: 0,
  oversize: 0,
  video: 0,
  withoutLocalArtists: 0,
  countryFiltered: 0,
  partialMatches: 0,
  missingArtistCredits: 0,
  specialPurposeCredits: 0,
  invalidCredits: 0,
  duplicateCredits: 0,
  invalidIsrc: 0,
  invalidDuration: 0,
  creditsInserted: 0,
  isrcInserted: 0,
  conflicts: 0,
  batches: 0,
  issues: 0,
};
export async function saveRecordings(
  tx: Tx,
  runId: number,
  previous: typeof initial,
  rows: RecordingRow[],
  params: { countries: string[]; limit: number | null; observedAt: string },
) {
  const c = { ...previous, batches: previous.batches + 1 };
  const local = await matchArtists(
    tx,
    rows.filter((r) => r.kind === 'recording'),
    params.countries,
  );
  const selected: (RecordingFact & { line: number })[] = [];
  const now = new Date();
  function sample(
    code: string,
    ordinal: number,
    mbid: string | null,
    line = c.processed,
    detail: string | null = null,
  ) {
    return {
      runId,
      scopeOrdinal: 1,
      itemKey: line + ':' + ordinal,
      stage: 'RECORDING',
      code,
      details: { line, mbid, detail },
      firstSeenAt: now,
      lastSeenAt: now,
    };
  }
  const issues: ReturnType<typeof sample>[] = [];
  function issue(...args: Parameters<typeof sample>) {
    if (args[1] <= 5) issues.push(sample(...args));
  }
  for (const r of rows) {
    if (c.selected === params.limit) break;
    c.processed++;
    if (r.kind === 'video') {
      c.video++;
      continue;
    }
    if (r.kind === 'invalid') {
      c.invalid++;
      issue('INVALID_RECORDING', c.invalid - c.oversize, null);
      continue;
    }
    if (r.kind === 'oversize') {
      c.invalid++;
      issue('TOO_MANY_FACTS', ++c.oversize, r.mbid);
      continue;
    }
    if (r.badDuration) issue('INVALID_DURATION', ++c.invalidDuration, r.mbid);
    for (let i = 0; i < r.badIsrc; i++)
      issue('INVALID_ISRC', ++c.invalidIsrc, r.mbid);
    for (let i = 0; i < r.badCredits; i++)
      issue('INVALID_ARTIST_CREDIT', ++c.invalidCredits, r.mbid);
    const artists = new Set<number>();
    let eligible = false,
      partial = r.badCredits > 0;
    for (const id of r.credits) {
      if (specialPurposeMbids.has(id)) {
        issue(
          'SPECIAL_PURPOSE_ARTIST',
          ++c.specialPurposeCredits,
          r.mbid,
          c.processed,
          id,
        );
        partial = true;
        continue;
      }
      const match = local.get(id);
      if (!match) {
        issue(
          'MISSING_ARTIST',
          ++c.missingArtistCredits,
          r.mbid,
          c.processed,
          id,
        );
        partial = true;
        continue;
      }
      if (artists.has(match.id)) c.duplicateCredits++;
      artists.add(match.id);
      eligible ||= match.eligible;
    }
    if (!artists.size) {
      issue('NO_LOCAL_ARTISTS', ++c.withoutLocalArtists, r.mbid);
      continue;
    }
    if (!eligible) {
      issue('COUNTRY_FILTERED', ++c.countryFiltered, r.mbid);
      continue;
    }
    c.selected++;
    if (partial) c.partialMatches++;
    selected.push({
      line: c.processed,
      mbid: r.mbid,
      title: r.title,
      duration: r.duration,
      artists: [...artists],
      isrcs: r.isrcs,
    });
  }
  const { stats, conflicts } = await writeRecordings(
    tx,
    selected,
    new Date(params.observedAt),
  );
  for (const k of Object.keys(stats) as (keyof typeof stats)[])
    c[k] += stats[k];
  for (const { index, field } of conflicts) {
    const r = selected[index];
    issue('RECORDING_CONFLICT', ++c.conflicts, r.mbid, r.line, field);
  }
  if (issues.length) await tx.importIssue.createMany({ data: issues });
  c.issues += issues.length;
  await checkpoint(tx, runId, c, 'RUNNING', null);
  return c;
}
