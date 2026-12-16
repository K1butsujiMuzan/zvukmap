import { parseArgs } from 'node:util';
import { z } from 'zod';
import { PlaybackCatalog } from './playback-catalog.js';
import { extractPlayback, readApprovals } from './playback-extract.js';
import type { PlaybackEntity } from './playback-source.js';

function positiveInteger(raw: string, max = Number.MAX_SAFE_INTEGER) {
  const parsed = Number(raw);
  if (
    !/^[1-9][0-9]*$/u.test(raw) ||
    !Number.isSafeInteger(parsed) ||
    parsed > max
  )
    throw new Error('INVALID_ARGUMENTS');
  return parsed;
}

async function main() {
  const { values } = parseArgs({
    options: {
      recording: { type: 'string' },
      release: { type: 'string' },
      output: { type: 'string' },
      'max-lines': { type: 'string' },
      all: { type: 'boolean' },
      batch: { type: 'string', default: '250' },
      countries: { type: 'string' },
      global: { type: 'boolean' },
      timestamp: { type: 'string' },
      'hash-inputs': { type: 'boolean' },
      'auto-links': { type: 'boolean' },
      apply: { type: 'boolean' },
      limit: { type: 'string' },
      approvals: { type: 'string' },
      'dry-run': { type: 'boolean' },
    },
  });
  const connectionString = process.env.DATABASE_URL;
  const entities: PlaybackEntity[] = ['recording', 'release'];
  const inputs = entities.flatMap((entity) => {
    const path = values[entity];
    return path ? [{ entity, path }] : [];
  });
  const countries = values.countries?.split(',');
  if (
    !!values['auto-links'] !== (values.limit !== undefined) ||
    (values['auto-links'] && values.approvals !== undefined) ||
    (values.apply && (!values['auto-links'] || values['dry-run'])) ||
    !connectionString ||
    !values.output ||
    !inputs.length ||
    Boolean(values.all) === (values['max-lines'] !== undefined) ||
    Boolean(values.global) === Boolean(countries) ||
    countries?.some((value) => !['RU', 'BY', 'KZ'].includes(value)) ||
    new Set(countries).size !== (countries?.length ?? 0)
  )
    throw new Error('INVALID_ARGUMENTS');

  const batch = positiveInteger(values.batch, 500);
  const maxLines =
    values['max-lines'] === undefined
      ? undefined
      : positiveInteger(values['max-lines']);
  const timestamp =
    values.timestamp === undefined
      ? undefined
      : z.iso.datetime().parse(values.timestamp);
  const approvals = values.approvals
    ? await readApprovals(values.approvals)
    : undefined;
  const controller = new AbortController();
  const stop = () => controller.abort(new Error('CANCELLED'));
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  const catalog = new PlaybackCatalog(connectionString);
  try {
    return await extractPlayback(
      {
        automatic:
          values.limit !== undefined
            ? {
                connectionString,
                limit: positiveInteger(values.limit),
                apply: !!values.apply,
              }
            : undefined,
        inputs,
        output: values.output,
        batch,
        maxLines,
        countries,
        timestamp,
        hashInputs: values['hash-inputs'],
        approvals,
        signal: controller.signal,
      },
      catalog,
    );
  } finally {
    await catalog.close();
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
  }
}

main()
  .then((report) => {
    console.log(JSON.stringify(report, null, 2));
    if (report.unmatchedApprovals.length || report.automatic?.totals.conflict)
      process.exitCode = 2;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : '';
    console.error(
      /^[A-Z][A-Z_]+$/u.test(message) ? message : 'PLAYBACK_EXTRACTION_FAILED',
    );
    process.exitCode = 1;
  });
