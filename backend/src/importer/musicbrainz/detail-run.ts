import { createHash } from 'node:crypto';
import { z } from 'zod';
import { withWriter, type Tx } from '../session.js';
import { sourceCode } from './catalog.js';
import {
  identity,
  lines,
  releaseLines,
  releaseLineTooLarge,
  snapshot,
} from './input.js';
import { checkpoint, options } from './run.js';
const settings = options
  .omit({ areaFile: true })
  .extend({ maxLines: z.int().positive().nullable().optional() });
const schema = settings.extend({
  metadata: z
    .object({
      timestamp: z.string(),
      replication: z.string(),
      schema: z.string(),
    })
    .nullable()
    .optional(),
  sha256: z.hash('sha256'),
  observedAt: z.iso.datetime(),
});
type Params = z.infer<typeof schema>;
function hash(s: string) {
  return createHash('sha256').update(s).digest('hex');
}
type Base = {
  processed: number;
  selected: number;
  invalid: number;
  inserted: number;
  updated: number;
  repeated: number;
  countryFiltered: number;
  withoutLocalArtists: number;
};
export function detailRunner<Row, C extends Base & Record<string, number>>(
  entity: 'release-group' | 'recording' | 'release',
  rulesVersion: string,
  initial: C,
  parse: (line: string | null) => Row,
  save: (tx: Tx, id: number, c: C, rows: Row[], params: Params) => Promise<C>,
  factCount: (row: Row) => number = () => 0,
  maxFacts = Infinity,
  extra?: {
    weight: (row: Row) => [number, number];
    check: () => Promise<void>;
    oversizedRow: () => Row;
  },
) {
  function key(p: Params) {
    return entity + ':' + hash(JSON.stringify(p));
  }
  function parseLine(line: string | null | typeof releaseLineTooLarge) {
    if (line !== releaseLineTooLarge) return parse(line);
    if (!extra) throw new Error('INVALID_IMPORT_CONFIGURATION');
    return extra.oversizedRow();
  }
  async function load(tx: Tx, id: number) {
    const run = await tx.importRun.findUniqueOrThrow({
      where: { id },
      include: { scopes: true },
    });
    const scope = run.scopes[0];
    const params = schema.parse(run.params);
    if ((entity !== 'release-group') !== (params.maxLines !== undefined))
      throw new Error('INVALID_PROGRESS');
    if (
      !scope ||
      run.scopes.length !== 1 ||
      scope.ordinal !== 1 ||
      run.kind !== 'DETAILS' ||
      run.rulesVersion !== rulesVersion ||
      scope.state !== run.state ||
      scope.sourceCode !== sourceCode ||
      scope.scopeKey !== key(params) ||
      scope.inputSnapshot !== params.sha256
    )
      throw new Error('INVALID_PROGRESS');
    const counts = z
      .record(z.string(), z.int().nonnegative())
      .parse(scope.counters);
    if (
      Object.keys(counts).length !== Object.keys(initial).length ||
      Object.keys(initial).some((k) => !Object.hasOwn(counts, k))
    )
      throw new Error('INVALID_PROGRESS');
    const counters = { ...initial, ...counts };
    const {
      processed,
      selected,
      inserted,
      updated,
      repeated,
      invalid,
      withoutLocalArtists,
      countryFiltered,
    } = counters;
    if (
      z.object({ line: z.int() }).parse(scope.cursor).line !== processed ||
      processed !==
        selected +
          invalid +
          withoutLocalArtists +
          countryFiltered +
          (counters.video ?? 0) ||
      (params.maxLines != null && processed > params.maxLines) ||
      selected !== inserted + updated + repeated ||
      (params.limit !== null && selected > params.limit)
    )
      throw new Error('INVALID_PROGRESS');
    return { id, params, counters, state: run.state, stopCode: run.stopCode };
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
        kind: 'DETAILS',
        rulesVersion,
        params,
        state: 'RUNNING',
        createdAt: now,
        startedAt: now,
        updatedAt: now,
        scopes: {
          create: {
            ordinal: 1,
            scopeKey: key(params),
            inputSnapshot: params.sha256,
            sourceCode,
            state: 'RUNNING',
            cursor: { line: 0 },
            counters: initial,
            updatedAt: now,
          },
        },
      },
    });
    return load(tx, run.id);
  }

  async function runImport(
    url: string,
    input: z.input<typeof settings> | number,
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
      const config = saved?.params ?? settings.parse(input);
      const { file, batch, limit, maxLines } = config;
      if ((entity !== 'release-group') !== (maxLines !== undefined))
        throw new Error('INVALID_ARGUMENTS');
      const { before, sha256, metadata } = await snapshot(file, signal);
      const timestamp = metadata?.timestamp ?? config.timestamp;
      if (!timestamp || (metadata && config.timestamp))
        throw new Error('INVALID_TIMESTAMP');
      const params = schema.parse({
        ...config,
        ...(entity === 'release' ? { metadata } : {}),
        sha256,
        observedAt: new Date(timestamp).toISOString(),
      });
      if (saved && key(saved.params) !== key(params)) {
        if (entity === 'release')
          await write((tx) =>
            checkpoint(tx, saved.id, saved.counters, 'FAILED', 'INPUT_CHANGED'),
          );
        throw new Error('INPUT_CHANGED');
      }
      const run = saved ?? (await write((tx) => start(tx, params)));
      const { id } = run;
      let c = run.counters;
      let failure = 'READ_ERROR';
      try {
        if (saved) await write((tx) => checkpoint(tx, id, c, 'RUNNING', null));
        onStart(id);
        await extra?.check();
        let position = 0,
          bytes = 0;
        let facts = 0,
          credits = 0,
          codes = 0;
        let lastLog = performance.now();
        let rows: Row[] = [];
        async function flush() {
          signal.throwIfAborted();
          if ((await identity(file)) !== before)
            throw new Error('INPUT_CHANGED');
          await extra?.check();
          failure = 'WRITE_ERROR';
          c = await write((tx) => save(tx, id, c, rows, params));
          rows = [];
          facts = credits = codes = 0;
          if (extra && performance.now() - lastLog >= 30000) {
            console.error(
              JSON.stringify({
                id,
                processed: c.processed,
                selected: c.selected,
                rss: process.memoryUsage().rss,
              }),
            );
            lastLog = performance.now();
          }
          bytes = 0;
          failure = 'READ_ERROR';
          onCommit?.(c.processed);
        }
        if (
          (limit === null || c.selected < limit) &&
          c.processed !== maxLines
        ) {
          const inputLines =
            entity === 'release'
              ? releaseLines(file, signal)
              : lines(file, signal, entity);
          for await (const line of inputLines) {
            if (++position <= c.processed) continue;
            const row = parseLine(line);
            const size = typeof line === 'string' ? Buffer.byteLength(line) : 0;
            const count = factCount(row);
            const [a, b] = extra?.weight(row) ?? [0, 0];
            if (
              rows.length &&
              (bytes + size > 8 * 1024 * 1024 ||
                facts + count > maxFacts ||
                credits + a > 8192 ||
                codes + b > 8192)
            ) {
              await flush();
              if (c.selected === limit) break;
            }
            rows.push(row);
            bytes += size;
            facts += count;
            credits += a;
            codes += b;
            if (
              rows.length >= batch ||
              bytes >= 8 * 1024 * 1024 ||
              position === maxLines
            )
              await flush();
            if (position === maxLines) break;
            if (limit !== null && c.selected >= limit) break;
          }
          if (position < c.processed) throw new Error('INPUT_CHANGED');
          if (rows.length) await flush();
        }
        signal.throwIfAborted();
        if ((await identity(file)) !== before) throw new Error('INPUT_CHANGED');
        const stopCode =
          maxLines === c.processed
            ? 'MAX_LINES'
            : limit === c.selected
              ? 'LIMIT'
              : 'EOF';
        await write((tx) => checkpoint(tx, id, c, 'COMPLETED', stopCode));
        return {
          id,
          state: 'COMPLETED',
          stopCode,
          ...(maxLines !== undefined ? { maxLines } : {}),
          counters: c,
        };
      } catch (error) {
        if (!lost.aborted) {
          if (
            error instanceof Error &&
            ['LOW_DISK_SPACE', 'DISK_CHECK_FAILED', 'ARCHIVE_ERROR'].includes(
              error.message,
            )
          )
            failure = error.message;
          const changed =
            error instanceof Error && error.message === 'INPUT_CHANGED';
          await write((tx) =>
            checkpoint(
              tx,
              id,
              c,
              changed ? 'FAILED' : 'PAUSED',
              changed
                ? 'INPUT_CHANGED'
                : cancel.aborted
                  ? 'CANCELLED'
                  : failure,
            ),
          );
        }
        throw error;
      }
    });
  }
  return { load, runImport };
}
