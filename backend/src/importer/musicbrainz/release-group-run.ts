import { createHash } from 'node:crypto';
import { z } from 'zod';
import { withWriter, type Tx } from '../session.js';
import { sourceCode } from './catalog.js';
import { identity, lines, snapshot } from './input.js';
import { checkpoint, options } from './run.js';
import { parseGroup, type GroupRow } from './release-group.js';
import { initial, saveGroups } from './release-group-batch.js';
const rulesVersion = 'mb-release-group-1';
const settings = options.omit({ areaFile: true });
const schema = settings.extend({
  sha256: z.hash('sha256'),
  observedAt: z.iso.datetime(),
});
type Params = z.infer<typeof schema>;
function hash(s: string) {
  return createHash('sha256').update(s).digest('hex');
}
function key(p: Params) {
  return 'release-group:' + hash(JSON.stringify(p));
}
export async function loadGroups(tx: Tx, id: number) {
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
    processed !== selected + invalid + withoutLocalArtists + countryFiltered ||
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
  return loadGroups(tx, run.id);
}

export async function importGroups(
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
        ? await write((tx) => loadGroups(tx, input))
        : null;
    if (saved && !['RUNNING', 'PAUSED'].includes(saved.state))
      throw new Error('NOT_RESUMABLE');
    const config = saved?.params ?? settings.parse(input);
    const { file, batch, limit } = config;
    const { before, sha256, metadata } = await snapshot(file, signal);
    const timestamp = metadata?.timestamp ?? config.timestamp;
    if (!timestamp || (metadata && config.timestamp))
      throw new Error('INVALID_TIMESTAMP');
    const params = schema.parse({
      ...config,
      sha256,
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
        bytes = 0;
      let rows: GroupRow[] = [];
      async function flush() {
        signal.throwIfAborted();
        if ((await identity(file)) !== before) throw new Error('INPUT_CHANGED');
        failure = 'WRITE_ERROR';
        c = await write((tx) => saveGroups(tx, id, c, rows, params));
        rows = [];
        bytes = 0;
        failure = 'READ_ERROR';
        onCommit?.(c.processed);
      }
      if (limit === null || c.selected < limit) {
        for await (const line of lines(file, signal, 'release-group')) {
          if (++position <= c.processed) continue;
          const row = parseGroup(line);
          rows.push(row);
          bytes += line ? Buffer.byteLength(line) : 0;

          if (rows.length >= batch || bytes >= 8 * 1024 * 1024) await flush();
          if (limit !== null && c.selected >= limit) break;
        }
        if (position < c.processed) throw new Error('INPUT_CHANGED');
        if (rows.length) await flush();
      }
      signal.throwIfAborted();
      if ((await identity(file)) !== before) throw new Error('INPUT_CHANGED');
      const stopCode = limit === c.selected ? 'LIMIT' : 'EOF';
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
