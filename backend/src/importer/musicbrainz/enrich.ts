import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { withWriter, type Tx } from '../session.js';
import { sourceCode } from './catalog.js';
import { identity, lines, snapshot } from './input.js';
import { checkpoint, options } from './run.js';
import { facts, type Row } from './facts.js';
import { initial, saveFacts, supplementary } from './enrichment-batch.js';

const rulesVersion = 'mb-enrichment-1';
const settings = options
  .omit({ areaFile: true })
  .extend({ genres: z.boolean().default(false) });
const schema = settings.extend({
  sha256: z.hash('sha256'),
  dictionaryHash: z.hash('sha256').nullable(),
  observedAt: z.iso.datetime(),
});
type Params = z.infer<typeof schema>;
function hash(s: string) {
  return createHash('sha256').update(s).digest('hex');
}
function key(p: Params) {
  return 'enrich:' + hash(JSON.stringify(p));
}
export async function dictionary() {
  const raw = await readFile('resources/musicbrainz-genres.json', 'utf8');
  const digest = hash(raw.replaceAll('\r\n', '\n'));
  if (
    digest !==
    '2e91d6f1a03b7ff34e4c9e39e48241d53c226f6120cb9c390a30d02374d6d6d9'
  )
    throw new Error('INVALID_GENRE_DICTIONARY');
  const data = z
    .record(z.uuid(), z.string().trim().min(1))
    .parse(JSON.parse(raw));
  return {
    values: new Map(Object.entries(data)),
    digest,
  };
}

export async function loadEnrichment(tx: Tx, id: number) {
  const run = await tx.importRun.findUniqueOrThrow({
    where: { id },
    include: { scopes: true },
  });
  const scope = run.scopes[0];
  const params = schema.parse(run.params);
  if (
    !scope ||
    run.scopes.length !== 1 ||
    scope.ordinal !== 1 ||
    run.kind !== 'ENRICHMENT' ||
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
  const { processed, filtered, matched, invalid, missing } = counters;
  if (
    z.object({ line: z.int() }).parse(scope.cursor).line !== processed ||
    processed !== filtered + matched + invalid + missing ||
    (params.limit !== null && processed - filtered > params.limit)
  )
    throw new Error('INVALID_PROGRESS');
  return { id, params, counters, state: run.state, stopCode: run.stopCode };
}
async function start(tx: Tx, params: Params) {
  const now = new Date();
  if (params.genres)
    await tx.dataSource.upsert({
      where: { code: supplementary },
      create: {
        code: supplementary,
        name: 'MusicBrainz genre associations (CC BY-NC-SA 3.0)',
        homeUrl: 'https://musicbrainz.org/doc/About/Data_License',
      },
      update: {},
    });
  const run = await tx.importRun.create({
    data: {
      kind: 'ENRICHMENT',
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
  return loadEnrichment(tx, run.id);
}

export async function enrich(
  url: string,
  input: z.input<typeof settings> | number,
  cancel: AbortSignal,
  onStart: (id: number) => void,
  onCommit?: (line: number) => void,
) {
  return withWriter(url, async (write, lost) => {
    const signal = AbortSignal.any([cancel, lost]);
    const saved =
      typeof input === 'number'
        ? await write((tx) => loadEnrichment(tx, input))
        : null;
    if (saved && !['RUNNING', 'PAUSED'].includes(saved.state))
      throw new Error('NOT_RESUMABLE');
    const config = saved?.params ?? settings.parse(input);
    const { file, countries, batch, limit } = config;
    const dict = config.genres ? await dictionary() : null;
    const { before, sha256, metadata } = await snapshot(file, signal);
    const timestamp = metadata?.timestamp ?? config.timestamp;
    if (!timestamp || (metadata && config.timestamp))
      throw new Error('INVALID_TIMESTAMP');
    const params = schema.parse({
      ...config,
      sha256,
      dictionaryHash: dict?.digest ?? null,
      observedAt: new Date(timestamp).toISOString(),
    });
    if (saved && key(saved.params) !== key(params))
      throw new Error('INPUT_CHANGED');
    const run = saved ?? (await write((tx) => start(tx, params)));
    const { id } = run;
    let c = run.counters;
    let failure = 'READ_ERROR';
    try {
      if (saved) await write((tx) => checkpoint(tx, id, c, 'RUNNING', null));
      onStart(id);
      let position = 0,
        selected = c.processed - c.filtered,
        bytes = 0;
      let rows: Row[] = [];
      async function flush() {
        signal.throwIfAborted();
        if ((await identity(file)) !== before) throw new Error('INPUT_CHANGED');
        failure = 'WRITE_ERROR';
        c = await write((tx) =>
          saveFacts(tx, id, c, rows, new Date(params.observedAt)),
        );
        rows = [];
        bytes = 0;
        failure = 'READ_ERROR';
        onCommit?.(c.processed);
      }
      if (limit === null || selected < limit) {
        for await (const line of lines(file, signal)) {
          if (++position <= c.processed) continue;
          const row = facts(line, countries, dict?.values ?? null);
          rows.push(row);
          bytes += line ? Buffer.byteLength(line) : 0;
          if (row !== 'filtered') selected++;
          if (rows.length >= batch || bytes >= 8 * 1024 * 1024) await flush();
          if (limit !== null && selected >= limit) break;
        }
        if (position < c.processed) throw new Error('INPUT_CHANGED');
        if (rows.length) await flush();
      }
      signal.throwIfAborted();
      if ((await identity(file)) !== before) throw new Error('INPUT_CHANGED');
      const stopCode = limit === selected ? 'LIMIT' : 'EOF';
      await write((tx) => checkpoint(tx, id, c, 'COMPLETED', stopCode));
      return { id, state: 'COMPLETED', stopCode, counters: c };
    } catch (error) {
      if (!lost.aborted) {
        const changed =
          error instanceof Error && error.message === 'INPUT_CHANGED';
        await write((tx) =>
          checkpoint(
            tx,
            id,
            c,
            changed ? 'FAILED' : 'PAUSED',
            changed ? 'INPUT_CHANGED' : cancel.aborted ? 'CANCELLED' : failure,
          ),
        );
      }
      throw error;
    }
  });
}
