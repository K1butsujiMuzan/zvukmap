import { createHash } from 'node:crypto';
import { z } from 'zod';
import { withWriter, type Tx } from '../session.js';
import { identity, lines, parseArtist, snapshot } from './input.js';
import { classify, saveArtist, sourceCode } from './catalog.js';

import { buildIndex } from './areas.js';
import { loadMatcher, type Matcher } from './matcher.js';
import { GeoBatch, initialGeo } from './geography.js';
const rulesVersion = 'mb-artist-4';
const reportableRules = new Set([
  'mb-artist-1',
  'mb-artist-2',
  'mb-artist-3',
  rulesVersion,
]);
const count = z.int().nonnegative();
export const options = z.strictObject({
  file: z.string().min(1),
  areaFile: z.string().min(1).optional(),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)),
  limit: z.int().positive().nullable(),
  batch: z.int().min(1).max(500),
  timestamp: z.iso.datetime().nullable(),
});
const paramsSchema = options.extend({
  areaHash: z.hash('sha256').optional(),
  sha256: z.hash('sha256'),
  metadata: z
    .strictObject({
      timestamp: z.string(),
      schema: z.string(),
      replication: z.string(),
    })
    .nullable(),
  observedAt: z.iso.datetime(),
});
const countersSchema = z.strictObject({
  withGeography: count.default(0),
  withoutGeography: count.default(0),
  mapped: count.default(0),
  countries: count.default(0),
  regions: count.default(0),
  cities: count.default(0),
  ambiguous: count.default(0),
  missing: count.default(0),
  conflicts: count.default(0),
  cycles: count.default(0),
  processed: count,
  inserted: count,
  updated: count,
  repeated: count,
  filtered: count,
  errors: count,
});
const cursorSchema = z.strictObject({ line: count });
type Params = z.infer<typeof paramsSchema>;
type Counters = z.infer<typeof countersSchema>;
function scopeKey(params: Params) {
  return (
    'artist:' +
    createHash('sha256').update(JSON.stringify(params)).digest('hex')
  );
}

export async function load(tx: Tx, id: number) {
  const run = await tx.importRun.findUniqueOrThrow({
    where: { id },
    include: { scopes: true },
  });
  const scope = run.scopes[0];
  if (!scope) throw new Error('INVALID_PROGRESS');
  const params = paramsSchema.parse(run.params);
  const counters = countersSchema.parse(scope.counters);
  const { line } = cursorSchema.parse(scope.cursor);
  if (
    run.kind !== 'BASE_CATALOG' ||
    !reportableRules.has(run.rulesVersion) ||
    run.scopes.length !== 1 ||
    scope.ordinal !== 1 ||
    scope.sourceCode !== sourceCode ||
    scope.scopeKey !== scopeKey(params) ||
    scope.inputSnapshot !== params.sha256 ||
    scope.state !== run.state ||
    line !== counters.processed ||
    line !==
      counters.inserted +
        counters.updated +
        counters.repeated +
        counters.filtered +
        counters.errors
  )
    throw new Error('INVALID_PROGRESS');
  return {
    id,
    rulesVersion: run.rulesVersion,
    params,
    counters,
    state: run.state,
    stopCode: run.stopCode,
  };
}

async function start(tx: Tx, params: Params) {
  const now = new Date();
  await tx.dataSource.upsert({
    where: { code: sourceCode },
    create: {
      code: sourceCode,
      name: 'MusicBrainz',
      homeUrl: 'https://musicbrainz.org',
    },
    update: {},
  });
  const run = await tx.importRun.create({
    data: {
      kind: 'BASE_CATALOG',
      state: 'RUNNING',
      rulesVersion,
      params,
      createdAt: now,
      startedAt: now,
      updatedAt: now,
      scopes: {
        create: {
          ordinal: 1,
          scopeKey: scopeKey(params),
          sourceCode,
          state: 'RUNNING',
          inputSnapshot: params.sha256,
          cursor: { line: 0 },
          counters: {
            ...initialGeo,
            processed: 0,
            filtered: 0,
            inserted: 0,
            updated: 0,
            repeated: 0,
            errors: 0,
          },
          updatedAt: now,
        },
      },
    },
  });
  return load(tx, run.id);
}

export async function checkpoint(
  tx: Tx,
  id: number,
  counters: Record<string, number> & { processed: number },
  state: string,
  stopCode: string | null,
) {
  const updatedAt = new Date();
  await tx.importScope.update({
    where: { runId_ordinal: { runId: id, ordinal: 1 } },
    data: {
      state,
      updatedAt,
      cursor: { line: counters.processed },
      counters,
    },
  });
  await tx.importRun.update({
    where: { id },
    data: {
      state,
      updatedAt,
      stopCode,
      finishedAt: ['FAILED', 'COMPLETED'].includes(state) ? updatedAt : null,
    },
  });
}

export function prepare(line: string | null, countries: string[]) {
  const a = parseArtist(line);
  const result = typeof a === 'string' ? a : classify(a, countries);
  const artist = typeof a === 'string' ? null : a;
  return { result, mbid: artist?.mbid ?? null, artist };
}
type Row = ReturnType<typeof prepare>;
export async function commitBatch(
  tx: Tx,
  id: number,
  previous: Counters,
  rows: Row[],
  observedAt: Date,
  matcher?: Matcher,
  writeLifeDates = true,
) {
  const geo = new GeoBatch(
    matcher ?? (await loadMatcher(tx, new Map())),
    observedAt,
    id,
  );
  const next = { ...previous };
  const issues = [];
  for (const { result, mbid } of rows) {
    const saved =
      typeof result === 'string'
        ? result
        : await saveArtist(tx, result, observedAt, writeLifeDates);
    const outcome = typeof saved === 'string' ? saved : saved.outcome;
    if (
      typeof saved !== 'string' &&
      saved.current &&
      typeof result !== 'string'
    )
      geo.add(result, saved.artistId, next.processed + 1, next);
    next.processed++;
    if (
      outcome === 'inserted' ||
      outcome === 'updated' ||
      outcome === 'repeated' ||
      outcome === 'filtered'
    )
      next[outcome]++;
    else {
      next.errors++;
      const now = new Date();
      issues.push({
        runId: id,
        scopeOrdinal: 1,
        itemKey: String(next.processed),
        stage: 'ARTIST',
        code: outcome,
        details: { mbid, line: next.processed },
        firstSeenAt: now,
        lastSeenAt: now,
      });
    }
  }
  await geo.save(tx);
  issues.push(...geo.issues);
  if (issues.length) await tx.importIssue.createMany({ data: issues });
  await checkpoint(tx, id, countersSchema.parse(next), 'RUNNING', null);
  return next;
}

export async function runImport(
  url: string,
  input: z.infer<typeof options> | number,
  cancel: AbortSignal,
  onStart: (id: number) => void,
  onCommit?: (line: number) => void,
) {
  return withWriter(url, async (write, lost) => {
    const signal = AbortSignal.any([cancel, lost]);
    const saved =
      typeof input === 'number' ? await write((tx) => load(tx, input)) : null;
    if (saved && !['RUNNING', 'PAUSED'].includes(saved.state))
      throw new Error('NOT_RESUMABLE');
    if (saved && ![rulesVersion, 'mb-artist-3'].includes(saved.rulesVersion))
      throw new Error('RULES_VERSION_CHANGED');
    const config = saved?.params ?? options.parse(input);
    const { file, countries, batch, limit } = config;
    const { before, sha256, metadata } = await snapshot(file, signal);
    const area = config.areaFile
      ? await snapshot(config.areaFile, signal)
      : null;
    if (
      metadata &&
      (!area?.metadata ||
        area.metadata.schema !== metadata.schema ||
        area.metadata.replication !== metadata.replication)
    )
      throw new Error('INCOMPATIBLE_AREA');
    const timestamp = metadata?.timestamp ?? config.timestamp;
    if (!timestamp || (metadata && config.timestamp))
      throw new Error('INVALID_TIMESTAMP');
    const params = paramsSchema.parse({
      ...config,
      areaHash: area?.sha256,
      sha256,
      metadata,
      observedAt: new Date(timestamp).toISOString(),
    });
    if (saved && scopeKey(saved.params) !== scopeKey(params))
      throw new Error('INPUT_CHANGED');
    const indexStart = performance.now();
    const index =
      area && config.areaFile
        ? await buildIndex(config.areaFile, area.before, signal)
        : new Map();
    const indexMs = Math.round(performance.now() - indexStart);
    const matcher = await write((tx) => loadMatcher(tx, index));
    const importStart = performance.now();
    const run = saved ?? (await write((tx) => start(tx, params)));
    const { id } = run;
    let counters = run.counters;
    let failure = 'READ_ERROR';
    try {
      if (saved)
        await write((tx) => checkpoint(tx, id, counters, 'RUNNING', null));
      onStart(id);
      let rows: Row[] = [];
      let batchBytes = 0;
      let position = 0;
      let selected = counters.processed - counters.filtered;
      async function flush() {
        if (before !== (await identity(file))) throw new Error('INPUT_CHANGED');
        signal.throwIfAborted();
        failure = 'WRITE_ERROR';
        counters = await write((tx) =>
          commitBatch(
            tx,
            id,
            counters,
            rows,
            new Date(params.observedAt),
            matcher,
            run.rulesVersion === rulesVersion,
          ),
        );
        rows = [];
        batchBytes = 0;
        onCommit?.(counters.processed);
        failure = 'READ_ERROR';
      }
      if (limit === null || selected < limit) {
        for await (const line of lines(file, signal)) {
          if (++position <= counters.processed) continue;
          const row = prepare(line, countries);
          batchBytes += line ? Buffer.byteLength(line) : 0;
          if (row.result !== 'filtered') selected++;
          rows.push(row);
          if (rows.length === batch || batchBytes >= 8 * 1024 * 1024)
            await flush();
          if (limit !== null && selected >= limit) break;
        }
        if (position < counters.processed) throw new Error('INPUT_CHANGED');
        if (rows.length) await flush();
      }
      signal.throwIfAborted();
      await write((tx) =>
        checkpoint(
          tx,
          id,
          counters,
          'COMPLETED',
          limit === selected ? 'LIMIT' : 'EOF',
        ),
      );
      return {
        id,
        state: 'COMPLETED',
        counters,
        indexMs,
        indexSize: index.size,
        importMs: Math.round(performance.now() - importStart),
      };
    } catch (error) {
      if (!lost.aborted) {
        const changed =
          error instanceof Error && error.message === 'INPUT_CHANGED';
        await write((tx) =>
          checkpoint(
            tx,
            id,
            counters,
            changed ? 'FAILED' : 'PAUSED',
            changed ? 'INPUT_CHANGED' : cancel.aborted ? 'CANCELLED' : failure,
          ),
        );
      }
      throw error;
    }
  });
}
