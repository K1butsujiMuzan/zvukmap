import type { Tx } from '../session.js';
import { checkpoint } from './run.js';
import { lookup } from './release-match.js';
import type { Row, Edition } from './release.js';
import { writeEditions, totals } from './release-writer.js';
export const initial = {
  ...totals,
  processed: 0,
  selected: 0,
  invalid: 0,
  withoutLocalArtists: 0,
  countryFiltered: 0,
  positions: 0,
  groupConflict: 0,
  missingRecording: 0,
  duplicate: 0,
  oversize: 0,
  noAudio: 0,
  invalidInput: 0,
  byRelease: 0,
  byNestedGroup: 0,
  byGroup: 0,
  byRecording: 0,
  byStoredRecording: 0,
  videosSkipped: 0,
  dataSkipped: 0,
  dataAudio: 0,
  pregaps: 0,
  badDates: 0,
  badCredits: 0,
  badIsrc: 0,
  badDurations: 0,
  creditCount: 0,
  isrcCount: 0,
  audioRead: 0,
  maxTracks: 0,
  batches: 0,
  issues: 0,
};
export async function processBatch(
  tx: Tx | null,
  runId: number | null,
  previous: typeof initial,
  rows: Row[],
  params: { countries: string[]; limit: number | null; observedAt: string },
) {
  const c = { ...previous, batches: previous.batches + 1 };
  const db = tx
    ? await lookup(
        tx,
        rows.filter((r): r is Edition => !r.error),
        params.countries,
      )
    : null;
  const selected: Edition[] = [];
  const issues: { code: string; line: number; mbid: string | null }[] = [];
  function sample(
    counter: keyof typeof initial,
    mbid?: string,
    code: string = counter,
  ) {
    if (++c[counter] <= 5)
      issues.push({ code, line: c.processed, mbid: mbid ?? null });
  }
  for (const r of rows) {
    if (c.selected === params.limit) break;
    c.processed++;
    for (const k of Object.keys(r.stats) as (keyof Row['stats'])[])
      c[k] += r.stats[k];
    if (r.error) {
      c.invalid++;
      if (r.error === 'RELEASE_LINE_TOO_LARGE')
        sample('oversize', r.id, r.error);
      else sample(r.error === 'invalid' ? 'invalidInput' : r.error, r.id);
      continue;
    }
    c.audioRead += r.tracks.length;
    c.maxTracks = Math.max(c.maxTracks, r.tracks.length);
    if (db) {
      const reasons = db.reasons(r, !!params.countries.length);
      if (!Object.values(reasons).some(Boolean)) {
        sample(
          params.countries.length &&
            Object.values(db.reasons(r, false)).some(Boolean)
            ? 'countryFiltered'
            : 'withoutLocalArtists',
          r.id,
        );
        continue;
      }
      const error = db.conflict(r);
      if (error) {
        c.invalid++;
        sample(error, r.id);
        continue;
      }
      for (const k of Object.keys(reasons) as (keyof typeof reasons)[])
        if (reasons[k]) c[k]++;
    }
    selected.push(r);
    c.selected++;
  }
  if (tx && db && runId !== null) {
    await writeEditions(tx, selected, db, new Date(params.observedAt), c);
    const now = new Date();
    if (issues.length)
      await tx.importIssue.createMany({
        data: issues.map(({ code, line, mbid }) => ({
          runId,
          scopeOrdinal: 1,
          itemKey: String(line),
          stage: 'RELEASE',
          code,
          details: { line, mbid },
          firstSeenAt: now,
          lastSeenAt: now,
        })),
      });
    c.issues += issues.length;
    await checkpoint(tx, runId, c, 'RUNNING', null);
  }
  return c;
}
