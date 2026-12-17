import { z } from 'zod';
import { setTimeout as delay } from 'node:timers/promises';
import { refreshHistoricalArtists } from '../../catalog/catalog-history.js';
import { Prisma } from '../../generated/prisma/client.js';
import { withWriter, type Tx } from '../session.js';
import { identity, snapshot } from './input.js';
import {
  openLifeDateManifest,
  type LifeDateCandidate,
} from './life-date-manifest.js';
import {
  missingLifeYears,
  lifeDateRulesVersion,
  type ArtistYears,
  type LifeYears,
} from './life-dates.js';

const runInput = z.object({
  manifestHash: z.hash('sha256'),
  archiveHash: z.hash('sha256'),
  archiveLines: z.int().nonnegative(),
  coverage: z.enum(['EOF', 'LIMIT']),
});
const counts = z.object({
  examined: z.int().nonnegative(),
  outOfScope: z.int().nonnegative(),
  missing: z.int().nonnegative(),
  unchanged: z.int().nonnegative(),
  updated: z.int().nonnegative(),
  conflicts: z.int().nonnegative(),
});
const emptyCounts = counts.parse({
  examined: 0,
  outOfScope: 0,
  missing: 0,
  unchanged: 0,
  updated: 0,
  conflicts: 0,
});
type Counts = z.infer<typeof counts>;
type Input = z.infer<typeof runInput>;
type Match = ArtistYears & {
  id: number;
  mbid: string;
  kind: string | null;
  ambiguous: boolean;
};
type Change = { artist: Match; source: LifeDateCandidate; dates: LifeYears };

function historicalYear(year: number | null) {
  return year !== null && year > 0 && year < 1950;
}

export async function inspectLifeDates(
  tx: Tx,
  candidates: LifeDateCandidate[],
  lock: boolean,
) {
  const active = candidates.filter(
    (row) => row.invalid || row.conflicting || historicalYear(row.deathYear),
  );
  const interesting = new Set(active.map(({ mbid }) => mbid));
  const matches = await tx.$queryRaw<Match[]>`
    SELECT a.id, e.external_id AS mbid, a.kind,
      a.birth_year AS "birthYear", a.death_year AS "deathYear",
      a.active_from_year AS "activeFromYear", a.active_to_year AS "activeToYear",
      EXISTS (SELECT 1 FROM artist_external_id other
        WHERE other.artist_id = a.id AND other.source_code = 'musicbrainz'
          AND other.namespace = 'artist_mbid' AND other.external_id <> e.external_id) AS ambiguous
    FROM artist_external_id e JOIN artist a ON a.id = e.artist_id
    WHERE e.source_code = 'musicbrainz' AND e.namespace = 'artist_mbid'
      AND e.external_id = ANY(${candidates.map(({ mbid }) => mbid)}::text[])
      AND (e.external_id = ANY(${[...interesting]}::text[])
        OR a.death_year BETWEEN 1 AND 1949 OR a.active_to_year BETWEEN 1 AND 1949)
    ORDER BY a.id
    ${lock ? Prisma.sql`FOR NO KEY UPDATE OF a` : Prisma.empty}
  `;
  const byMbid = new Map(matches.map((artist) => [artist.mbid, artist]));
  const totals = { ...emptyCounts, examined: candidates.length };
  const changes: Change[] = [];
  const issues: {
    code: string;
    details: Prisma.InputJsonObject;
    line: number;
  }[] = [];
  for (const row of candidates) {
    const artist = byMbid.get(row.mbid);
    if (!artist) {
      if (interesting.has(row.mbid)) totals.missing++;
      else totals.outOfScope++;
      continue;
    }
    const dates = missingLifeYears(artist, row);
    const code = row.conflicting
      ? 'CONFLICTING_DUMP_ROWS'
      : row.invalid
        ? 'INVALID_DUMP_DATES'
        : artist.kind !== 'PERSON'
          ? 'KIND_MISMATCH'
          : artist.ambiguous
            ? 'AMBIGUOUS_MBID'
            : !dates
              ? 'DATE_CONFLICT'
              : null;
    if (code !== null) {
      totals.conflicts++;
      issues.push({
        code,
        line: row.line,
        details: {
          artistId: artist.id,
          mbid: row.mbid,
          line: row.line,
          offeredBirthYear: row.birthYear,
          offeredDeathYear: row.deathYear,
          birthYear: artist.birthYear,
          deathYear: artist.deathYear,
          activeFromYear: artist.activeFromYear,
          activeToYear: artist.activeToYear,
        },
      });
    } else if (
      dates &&
      (artist.birthYear !== dates.birthYear ||
        artist.deathYear !== dates.deathYear)
    ) {
      totals.updated++;
      changes.push({ artist, source: row, dates });
    } else totals.unchanged++;
  }
  return { totals, changes, issues };
}

function addCounts(previous: Counts, next: Counts): Counts {
  return {
    examined: previous.examined + next.examined,
    outOfScope: previous.outOfScope + next.outOfScope,
    missing: previous.missing + next.missing,
    unchanged: previous.unchanged + next.unchanged,
    updated: previous.updated + next.updated,
    conflicts: previous.conflicts + next.conflicts,
  };
}

export async function writeLifeDateChanges(
  tx: Tx,
  runId: number,
  changes: Change[],
) {
  if (!changes.length) return;
  const ids = changes.map(({ artist }) => artist.id);
  const [result] = await tx.$queryRaw<{ written: number }[]>`
    WITH offered AS (
      SELECT * FROM unnest(${ids}::integer[],
        ${changes.map(({ source }) => source.mbid)}::text[],
        ${changes.map(({ source }) => source.line)}::integer[],
        ${changes.map(({ artist }) => artist.birthYear)}::smallint[],
        ${changes.map(({ artist }) => artist.deathYear)}::smallint[],
        ${changes.map(({ dates }) => dates.birthYear)}::smallint[],
        ${changes.map(({ dates }) => dates.deathYear)}::smallint[]
      ) AS c(id, mbid, line, prior_birth, prior_death, next_birth, next_death)
    ), changed AS (
      UPDATE artist a SET birth_year = c.next_birth, death_year = c.next_death
      FROM offered c WHERE a.id = c.id AND a.kind = 'PERSON'
        AND (a.birth_year, a.death_year) IS NOT DISTINCT FROM (c.prior_birth, c.prior_death)
      RETURNING c.*
    ), logged AS (
      INSERT INTO artist_life_date_change
        (run_id, artist_id, mbid, source_line, before_birth_year, before_death_year,
         after_birth_year, after_death_year)
      SELECT ${runId}, id, mbid, line, prior_birth, prior_death, next_birth, next_death
      FROM changed RETURNING artist_id
    ) SELECT count(*)::integer AS written FROM logged
  `;
  if (result.written !== ids.length)
    throw new Error('Artist dates changed during the batch');
  await refreshHistoricalArtists(tx, ids);
  await tx.$executeRaw`
    DELETE FROM artist_catalog_history_dirty
    WHERE artist_id = ANY(${ids}::integer[]) AND changed_xid = pg_current_xact_id()::text
  `;
}

export async function lifeDateRun(tx: Tx, id: number) {
  const run = await tx.importRun.findUniqueOrThrow({
    where: { id },
    include: { scopes: true },
  });
  const scope = run.scopes[0];
  if (
    run.kind !== 'DETAILS' ||
    run.rulesVersion !== lifeDateRulesVersion ||
    run.scopes.length !== 1 ||
    scope.ordinal !== 1 ||
    scope.state !== run.state
  )
    throw new Error('Invalid life date run');
  const input = runInput.parse(run.params);
  const { row } = z.object({ row: z.int().nonnegative() }).parse(scope.cursor);
  const totals = counts.parse(scope.counters);
  if (
    scope.inputSnapshot !== input.archiveHash ||
    row > input.archiveLines ||
    totals.examined !==
      totals.outOfScope +
        totals.missing +
        totals.unchanged +
        totals.updated +
        totals.conflicts
  )
    throw new Error('Invalid life date checkpoint');
  return { id, input, row, totals, state: run.state, stopCode: run.stopCode };
}

async function startRun(tx: Tx, input: Input) {
  const now = new Date();
  const run = await tx.importRun.create({
    data: {
      kind: 'DETAILS',
      state: 'RUNNING',
      rulesVersion: lifeDateRulesVersion,
      params: input,
      createdAt: now,
      startedAt: now,
      updatedAt: now,
      scopes: {
        create: {
          ordinal: 1,
          sourceCode: 'musicbrainz',
          scopeKey: 'person-life-dates',
          state: 'RUNNING',
          inputSnapshot: input.archiveHash,
          cursor: { row: 0 },
          counters: emptyCounts,
          updatedAt: now,
        },
      },
    },
  });
  return lifeDateRun(tx, run.id);
}

async function checkpoint(
  tx: Tx,
  id: number,
  row: number,
  totals: Counts,
  state: 'RUNNING' | 'COMPLETED' | 'PAUSED',
  stopCode: string | null,
) {
  const now = new Date();
  await tx.importScope.update({
    where: { runId_ordinal: { runId: id, ordinal: 1 } },
    data: { state, updatedAt: now, cursor: { row }, counters: totals },
  });
  await tx.importRun.update({
    where: { id },
    data: {
      state,
      stopCode,
      updatedAt: now,
      finishedAt: state === 'COMPLETED' ? now : null,
    },
  });
}

type Options = {
  manifest: string;
  batch: number;
  batches: number;
  intervalMs: number;
};
type Report = (report: unknown) => void;

export async function dryRunLifeDates(
  tx: Tx,
  options: Options,
  signal: AbortSignal,
  report: Report,
) {
  const manifest = openLifeDateManifest(options.manifest);
  try {
    let totals = { ...emptyCounts };
    const issues: Awaited<ReturnType<typeof inspectLifeDates>>['issues'] = [];
    let row = 0;
    let complete = false;
    for (let batch = 0; batch < options.batches; batch++) {
      signal.throwIfAborted();
      const candidates = manifest.batch(row, options.batch);
      if (!candidates.length) {
        complete = true;
        break;
      }
      const next = await inspectLifeDates(tx, candidates, false);
      row = candidates.at(-1)!.line;
      totals = addCounts(totals, next.totals);
      issues.push(...next.issues.slice(0, 20 - issues.length));
      if (batch % 20 === 0) report({ row, totals });
      if (options.intervalMs)
        await delay(options.intervalMs, undefined, { signal });
    }
    return {
      dryRun: true,
      manifest: manifest.state,
      row,
      totals,
      complete,
      sampleConflicts: issues,
    };
  } finally {
    manifest.close();
  }
}

export async function applyLifeDates(
  url: string,
  options: Options,
  resume: number | undefined,
  cancel: AbortSignal,
  report: Report,
) {
  const file = await snapshot(options.manifest, cancel);
  const manifest = openLifeDateManifest(options.manifest);
  try {
    const input: Input = {
      manifestHash: file.sha256,
      archiveHash: manifest.state.sha256,
      archiveLines: manifest.state.line,
      coverage: manifest.state.finished!,
    };
    return await withWriter(url, async (write, lost) => {
      const run =
        resume === undefined
          ? await write((tx) => startRun(tx, input))
          : await write((tx) => lifeDateRun(tx, resume));
      if (run.input.manifestHash !== input.manifestHash)
        throw new Error('INPUT_CHANGED');
      if (run.state === 'COMPLETED') return run;
      if (!['RUNNING', 'PAUSED'].includes(run.state))
        throw new Error('NOT_RESUMABLE');
      let { row, totals } = run;
      report({ runId: run.id, row, totals });
      for (let batch = 0; batch < options.batches && !cancel.aborted; batch++) {
        lost.throwIfAborted();
        if (file.before !== (await identity(options.manifest)))
          throw new Error('INPUT_CHANGED');
        const candidates = manifest.batch(row, options.batch);
        if (!candidates.length) {
          await write((tx) =>
            checkpoint(tx, run.id, row, totals, 'COMPLETED', input.coverage),
          );
          return await write((tx) => lifeDateRun(tx, run.id));
        }
        const nextRow = candidates.at(-1)!.line;
        totals = await write(async (tx) => {
          await tx.$executeRaw`SET LOCAL lock_timeout = '500ms'`;
          await tx.$executeRaw`SET LOCAL statement_timeout = '10s'`;
          const next = await inspectLifeDates(tx, candidates, true);
          await writeLifeDateChanges(tx, run.id, next.changes);
          if (next.issues.length) {
            const now = new Date();
            await tx.importIssue.createMany({
              data: next.issues.map(({ code, details, line }) => ({
                runId: run.id,
                scopeOrdinal: 1,
                itemKey: String(line),
                stage: 'PERSON_LIFE_DATES',
                code,
                details,
                firstSeenAt: now,
                lastSeenAt: now,
              })),
            });
          }
          const sum = addCounts(totals, next.totals);
          await checkpoint(tx, run.id, nextRow, sum, 'RUNNING', null);
          return sum;
        });
        row = nextRow;
        if (batch % 20 === 0) report({ runId: run.id, row, totals });
        if (options.intervalMs && !cancel.aborted)
          await delay(options.intervalMs);
      }
      await write((tx) =>
        checkpoint(
          tx,
          run.id,
          row,
          totals,
          'PAUSED',
          cancel.aborted ? 'SIGNAL' : 'BATCH_LIMIT',
        ),
      );
      return await write((tx) => lifeDateRun(tx, run.id));
    });
  } finally {
    manifest.close();
  }
}
