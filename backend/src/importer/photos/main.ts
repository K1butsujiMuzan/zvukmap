import { mass } from './mass.js';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { runPhotos } from './import.js';
import { Wikimedia } from './wikimedia.js';

async function main() {
  const { values: v } = parseArgs({
    options: {
      mass: { type: 'boolean' },
      'action-api': { type: 'boolean' },
      resume: { type: 'string' },
      status: { type: 'string' },
      stats: { type: 'boolean' },
      priority: { type: 'string' },
      batch: { type: 'string' },
      seconds: { type: 'string' },
      'interval-ms': { type: 'string' },
      file: { type: 'string' },
      scan: { type: 'string' },
      offset: { type: 'string' },
      countries: { type: 'string' },
      global: { type: 'boolean' },
      limit: { type: 'string' },
      after: { type: 'string' },
      'max-requests': { type: 'string' },
      'dry-run': { type: 'boolean' },
      apply: { type: 'boolean' },
    },
  });
  const url = process.env.DATABASE_URL;
  const int = z.coerce.number().int().positive();
  if (v.mass || v.resume !== undefined || v.status !== undefined || v.stats) {
    if (
      !url ||
      v.countries !== undefined ||
      v.global ||
      v.scan !== undefined ||
      v.offset !== undefined ||
      v.after !== undefined ||
      (v.apply && v['dry-run']) ||
      (v.resume !== undefined &&
        (!v.apply ||
          v.file !== undefined ||
          v.priority !== undefined ||
          v.mass)) ||
      ((v.status !== undefined || v.stats) &&
        (v.apply || v.mass || v.file !== undefined || v['dry-run'])) ||
      (v.status !== undefined && v.priority !== undefined)
    )
      throw Error('INVALID_ARGUMENTS');
    const stop = new AbortController();
    const cancel = () => stop.abort();
    process.on('SIGINT', cancel);
    process.on('SIGTERM', cancel);
    try {
      return await mass(
        url,
        {
          apply: !!v.apply,
          actionApi: v['action-api'],
          resume: int.optional().parse(v.resume),
          status: int.optional().parse(v.status),
          stats: v.stats,
          file: v.file,
          priority: v.priority,
          limit: int.max(v.apply ? 10000000 : 500).parse(v.limit ?? 20),
          batch: int.max(50).parse(v.batch ?? 25),
          seconds: int.max(86400).parse(v.seconds ?? 600),
          interval: int
            .min(1000)
            .max(60000)
            .parse(v['interval-ms'] ?? 2000),
          maxRequests: int.max(86400).parse(v['max-requests'] ?? 30),
        },
        stop.signal,
      );
    } finally {
      process.off('SIGINT', cancel);
      process.off('SIGTERM', cancel);
    }
  }
  if (
    v.batch !== undefined ||
    v.seconds !== undefined ||
    v.priority !== undefined ||
    v['interval-ms'] !== undefined ||
    !url ||
    !!v.global === !!v.countries ||
    !!v.scan !== !!v.file ||
    (v.offset !== undefined && !v.file) ||
    (v.apply && v['dry-run'])
  )
    throw Error('INVALID_ARGUMENTS');
  const positive = z.coerce.number().int().positive();
  const countries = v.countries
    ? z.array(z.string().regex(/^[A-Z]{2}$/)).parse(v.countries.split(','))
    : [];
  return runPhotos(
    url,
    {
      file: v.file,
      offset: z.coerce
        .number()
        .int()
        .min(0)
        .parse(v.offset ?? 0),
      scan: v.file ? positive.max(100000).parse(v.scan) : 0,
      limit: positive.max(500).parse(v.limit),
      after: z.coerce
        .number()
        .int()
        .min(0)
        .max(2147483647)
        .parse(v.after ?? 0),
      countries,
      apply: !!v.apply,
    },
    new Wikimedia(
      positive.max(100).parse(v['max-requests']),
      fetch,
      1000,
      undefined,
      30000,
      !!v['action-api'],
    ),
  );
}
main()
  .then((report) => {
    console.log(JSON.stringify(report, null, 2));
    if (report.errors.length) process.exitCode = 2;
  })
  .catch((e: unknown) => {
    console.error(
      e instanceof Error && /^[A-Z_]+$/.test(e.message)
        ? e.message
        : e instanceof z.ZodError
          ? 'INVALID_ARGUMENTS'
          : 'PHOTO_IMPORT_FAILED',
    );
    process.exitCode = 1;
  });
