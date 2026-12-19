import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { report, runGeo, settings } from './geo-run.js';

const controller = new AbortController();
for (const name of ['SIGINT', 'SIGTERM'] as const)
  process.once(name, () => controller.abort());
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw Error('DATABASE_URL_REQUIRED');
  const [command, ...args] = process.argv.slice(2);
  const hooks = {
    started: (runId: number) => console.error(JSON.stringify({ runId })),
  };
  if (command === 'report' || command === 'resume') {
    if (
      args.length !== 1 ||
      !/^\d+$/.test(args[0]) ||
      !Number.isSafeInteger(+args[0]) ||
      +args[0] < 1
    )
      throw Error('INVALID_ARGUMENTS');
    return command === 'report'
      ? report(url, +args[0])
      : runGeo(url, +args[0], false, controller.signal, hooks);
  }
  const { values: v } = parseArgs({
    args,
    options: {
      artist: { type: 'string' },
      area: { type: 'string' },
      manifest: { type: 'string' },
      limit: { type: 'string' },
      batch: { type: 'string' },
      all: { type: 'boolean' },
    },
  });
  if (
    !['apply', 'dry-run'].includes(command) ||
    !v.artist ||
    !v.area ||
    !v.manifest ||
    Boolean(v.all) === (v.limit !== undefined)
  )
    throw Error('INVALID_ARGUMENTS');
  const input = settings.parse({
    file: resolve(v.artist),
    area: resolve(v.area),
    manifest: resolve(v.manifest),
    batch: Number(v.batch ?? 500),
    limit: v.limit === undefined ? null : Number(v.limit),
  });
  return runGeo(url, input, command === 'dry-run', controller.signal, hooks);
}
try {
  console.log(JSON.stringify(await main()));
} catch (e) {
  const message = e instanceof Error ? e.message : '';
  console.error(
    controller.signal.aborted
      ? 'CANCELLED'
      : /^[A-Z_0-9:-]{3,48}$/.test(message)
        ? message
        : 'GEO_ERROR: check arguments, inputs and database',
  );
  process.exitCode = 1;
}
