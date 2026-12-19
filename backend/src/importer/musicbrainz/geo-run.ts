import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { withWriter, type Tx } from '../session.js';
import { digest } from '../geography/reference.js';
import { buildIndex } from './areas.js';
import { identity, lines, snapshot } from './input.js';
import { checkpoint, prepare } from './run.js';
import { loadMatcher, type VerifiedArea } from './matcher.js';
import {
  geographyBatch,
  initial,
  Seen,
  type Counts,
  type Row,
  type Context,
} from './geo-batch.js';
import { sourceCode } from './catalog.js';

const version = 'mb-geo-1';
const accepted =
  '1f7a6c615da82255c0c15a8ee18dd9e1ed8ca1186de7fe257708172ab0a33455';
// Artist snapshot 20261212-001002, verified in DATA_SOURCES.md.
const artistHash =
  '94e8b8cebbc0c2612fa79f74e24090e69ccec57a63bd59b5f31eaa3772d1cb3f';
const path = z.string().min(1);
export const settings = z.strictObject({
  file: path,
  area: path,
  manifest: path,
  batch: z.int().min(1).max(2000),
  limit: z.int().positive().nullable(),
});
type Input = z.infer<typeof settings>;
const schema = settings.extend({
  sha: z.hash('sha256'),
  areaHash: z.hash('sha256'),
  manifestHash: z.hash('sha256'),
  decisions: z.hash('sha256'),
  observed: z.iso.datetime(),
});
type Params = z.infer<typeof schema>;
type Transaction = <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;
const key = (params: Params) =>
  version + ':' + digest(JSON.stringify(schema.parse(params)));
const elapsed = (start: number) => Math.round(performance.now() - start);
function summary(
  id: number | null,
  state: string,
  stopCode: string | null,
  counters: Counts,
) {
  const groups = Object.fromEntries(
    ['world', 'RU', 'BY', 'KZ'].map((group) => [
      group,
      Object.fromEntries(
        [
          'evidence',
          'uniqueArtists',
          'uniqueCITY',
          'uniqueREGION',
          'inserted',
          'COUNTRY_to_REGION',
          'COUNTRY_to_CITY',
          'REGION_to_CITY',
          'unchanged',
          'newer',
          'morePrecise',
          'conflict',
        ].map((metric) => [metric, counters[group + '_' + metric] ?? 0]),
      ),
    ]),
  );
  return {
    id,
    state,
    stopCode,
    counters,
    groups,
    rowsPerSecond: Math.round(
      (1000 * counters.processed) / Math.max(1, counters.processingMs),
    ),
  };
}
async function load(tx: Tx, id: number) {
  const run = await tx.importRun.findUniqueOrThrow({
    where: { id },
    include: { scopes: true },
  });
  const scope = run.scopes[0];
  const params = schema.parse(run.params);
  const counts = z
    .record(z.string(), z.int().nonnegative())
    .parse(scope?.counters);
  if (
    run.kind !== 'ENRICHMENT' ||
    run.rulesVersion !== version ||
    run.scopes.length !== 1 ||
    scope.ordinal !== 1 ||
    scope.sourceCode !== sourceCode ||
    scope.state !== run.state ||
    scope.scopeKey !== key(params) ||
    scope.inputSnapshot !== params.sha ||
    Object.keys(initial).some((k) => !Object.hasOwn(counts, k)) ||
    z.object({ line: z.int() }).parse(scope.cursor).line !== counts.processed ||
    counts.processed !==
      counts.invalidOrFiltered +
        counts.matchedArtists +
        counts.duplicates +
        counts.missingArtist ||
    (params.limit !== null && counts.processed > params.limit)
  )
    throw Error('INVALID_PROGRESS');
  return {
    ...summary(id, run.state, run.stopCode, { ...initial, ...counts }),
    params,
  };
}
async function start(tx: Tx, params: Params) {
  const now = new Date();
  const run = await tx.importRun.create({
    data: {
      kind: 'ENRICHMENT',
      rulesVersion: version,
      params,
      state: 'RUNNING',
      createdAt: now,
      startedAt: now,
      updatedAt: now,
      scopes: {
        create: {
          ordinal: 1,
          scopeKey: key(params),
          inputSnapshot: params.sha,
          sourceCode,
          state: 'RUNNING',
          cursor: { line: 0 },
          counters: initial,
          updatedAt: now,
        },
      },
    },
  });
  return run.id;
}
async function readOnly<T>(
  url: string,
  work: (read: Transaction) => Promise<T>,
) {
  const db = new PrismaClient({ adapter: new PrismaPg(url) });
  try {
    return await work((fn) =>
      db.$transaction(
        async (tx) => {
          await tx.$executeRaw`SET TRANSACTION READ ONLY`;
          return fn(tx);
        },
        { timeout: 60000 },
      ),
    );
  } finally {
    await db.$disconnect();
  }
}
export const report = (url: string, id: number) =>
  readOnly(url, (read) => read((tx) => load(tx, id)));
async function inputs(
  config: Input,
  signal: AbortSignal,
  transaction: Transaction,
) {
  const begin = performance.now();
  const artist = await snapshot(config.file, signal);
  if (artist.sha256 !== artistHash) throw Error('INPUT_CHANGED');
  const area = await snapshot(config.area, signal);
  const before = await identity(config.manifest);
  const bytes = await readFile(config.manifest, { signal });
  const manifestHash = digest(bytes);
  // Only the exact geo-1 bytes accepted after the offline audit can be applied.
  if (manifestHash !== accepted) throw Error('MANIFEST_MISMATCH');
  const manifest = JSON.parse(bytes.toString()) as {
    area: { sha256: string };
    rows: VerifiedArea[];
  };
  if (
    area.sha256 !== manifest.area.sha256 ||
    !artist.metadata ||
    !area.metadata ||
    artist.metadata.schema !== area.metadata.schema ||
    artist.metadata.replication !== area.metadata.replication
  )
    throw Error('INCOMPATIBLE_AREA');
  const validationMs = elapsed(begin);
  const time = performance.now();
  const index = await buildIndex(config.area, area.before, signal);
  const indexMs = elapsed(time);
  const loadStart = performance.now();
  const matcher = await transaction((tx) =>
    loadMatcher(tx, index, manifest.rows),
  );
  const targets = manifest.rows.map((row) => {
    const m = matcher.resolve(row.mbid);
    if (
      m.reason ||
      !m.place ||
      m.place.mapId !== row.mapId ||
      m.node?.id !== row.mbid
    )
      throw Error('MANIFEST_DB_CONFLICT');
    return [
      row.mbid,
      m.place.id,
      m.place.regionId,
      m.place.countryId,
      m.method,
    ];
  });
  const observedAt = new Date(artist.metadata.timestamp);
  const params = schema.parse({
    ...config,
    sha: artist.sha256,
    areaHash: area.sha256,
    manifestHash,
    observed: observedAt.toISOString(),
    decisions: digest(JSON.stringify(targets)),
  });
  const ctx = {
    matcher,
    verified: new Set(manifest.rows.map((r) => r.mbid)),
    observedAt,
    manifestHash,
  };
  const check = async () => {
    if (
      (await identity(config.file)) !== artist.before ||
      (await identity(config.area)) !== area.before ||
      (await identity(config.manifest)) !== before
    )
      throw Error('INPUT_CHANGED');
  };
  return {
    params,
    ctx,
    check,
    timing: { validationMs, indexMs, matcherMs: elapsed(loadStart) },
  };
}
type Hooks = {
  started?: (id: number) => void;
  commit?: (line: number) => void;
};
export async function executeGeo(
  transaction: Transaction,
  input: Input | number,
  dry: boolean,
  signal: AbortSignal,
  hooks: Hooks = {},
  initialize: (
    config: Input,
    signal: AbortSignal,
    transaction: Transaction,
  ) => Promise<{
    params: Params;
    ctx: Context;
    check: () => Promise<void>;
    timing: Record<string, number>;
  }> = inputs,
) {
  const saved =
    typeof input === 'number'
      ? await transaction((tx) => load(tx, input))
      : null;
  if (saved && (dry || !['RUNNING', 'PAUSED'].includes(saved.state)))
    throw Error('NOT_RESUMABLE');
  const config = saved?.params ?? settings.parse(input);
  const { params, ctx, check, timing } = await initialize(
    config,
    signal,
    transaction,
  );
  if (saved && key(saved.params) !== key(params)) throw Error('INPUT_CHANGED');
  await check();
  signal.throwIfAborted();
  const id = dry
    ? null
    : (saved?.id ?? (await transaction((tx) => start(tx, params))));
  let c: Counts = saved?.counters ?? { ...initial };
  const prefix = c.processed,
    seen = new Seen();
  let position = 0,
    bytes = 0,
    rows: Row[] = [],
    replayed: Counts = { ...initial };
  let begin = performance.now(),
    replayMs = 0,
    lastLog = begin;
  const previousMs = c.processingMs;
  async function flush() {
    signal.throwIfAborted();
    await check();
    if (position <= prefix) {
      // Rebuild exact distinct sets without persisting millions of IDs in the checkpoint.
      replayed = await transaction((tx) =>
        geographyBatch(tx, null, ctx, seen, rows, replayed, true),
      );
      if (position === prefix) {
        if (
          replayed.matchedArtists !== c.matchedArtists ||
          replayed.world_evidence !== c.world_evidence
        )
          throw Error('CATALOG_CHANGED');
        replayMs = elapsed(begin);
        begin = performance.now();
      }
    } else {
      c = await transaction((tx) =>
        geographyBatch(tx, id, ctx, seen, rows, {
          ...c,
          processingMs: previousMs + elapsed(begin),
          rssPeakMB: Math.max(
            c.rssPeakMB,
            Math.ceil(process.resourceUsage().maxRSS / 1024),
          ),
        }),
      );
      hooks.commit?.(c.processed);
    }
    rows = [];
    bytes = 0;
    if (performance.now() - lastLog > 30000) {
      console.error(JSON.stringify({ id, position, processed: c.processed }));
      lastLog = performance.now();
    }
  }
  try {
    if (id !== null) {
      if (saved)
        await transaction((tx) => checkpoint(tx, id, c, 'RUNNING', null));
      hooks.started?.(id);
    }
    if (c.processed !== config.limit) {
      for await (const line of lines(config.file, signal)) {
        signal.throwIfAborted();
        const size = line ? Buffer.byteLength(line) : 0;
        if (rows.length && bytes + size > 8388608) await flush();
        rows.push(prepare(line, []));
        bytes += size;
        position++;
        if (
          rows.length >= config.batch ||
          position === prefix ||
          position === config.limit
        )
          await flush();
        if (position === config.limit) break;
      }
      if (position < prefix) throw Error('INPUT_CHANGED');
      if (rows.length) await flush();
    }
    signal.throwIfAborted();
    await check();
    c.processingMs = previousMs + elapsed(begin);
    const stop = config.limit === c.processed ? 'LIMIT' : 'EOF';
    if (id !== null)
      await transaction((tx) => checkpoint(tx, id, c, 'COMPLETED', stop));
    return { ...summary(id, 'COMPLETED', stop, c), dry, ...timing, replayMs };
  } catch (error) {
    if (id !== null)
      await transaction((tx) =>
        checkpoint(
          tx,
          id,
          c,
          'PAUSED',
          signal.aborted ? 'CANCELLED' : 'BATCH_ERROR',
        ),
      );
    throw error;
  }
}
export function runGeo(
  url: string,
  input: Input | number,
  dry: boolean,
  cancel: AbortSignal,
  hooks: Hooks = {},
) {
  return dry
    ? readOnly(url, (read) => executeGeo(read, input, true, cancel, hooks))
    : withWriter(url, (write, lost) =>
        executeGeo(write, input, false, AbortSignal.any([cancel, lost]), hooks),
      );
}
