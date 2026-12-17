import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import { Prisma, PrismaClient } from '../../generated/prisma/client.js';
import {
  applyLifeDates,
  dryRunLifeDates,
  lifeDateRun,
} from './life-date-backfill.js';
import { prepareLifeDateManifest } from './life-date-manifest.js';

const cancel = new AbortController();
for (const event of ['SIGINT', 'SIGTERM'] as const)
  process.once(event, () => cancel.abort());
const report = (result: unknown) => console.log(JSON.stringify(result));
const positiveInt = z.coerce.number().int().positive();

async function main() {
  const [mode, ...args] = process.argv.slice(2);
  if (mode === 'prepare') {
    const { values } = parseArgs({
      args,
      options: {
        file: { type: 'string' },
        manifest: { type: 'string' },
        'max-lines': { type: 'string' },
      },
    });
    const file = resolve(z.string().min(1).parse(values.file));
    const manifest = resolve(z.string().min(1).parse(values.manifest));
    const maxLines =
      values['max-lines'] === undefined
        ? null
        : positiveInt.max(2147483647).parse(values['max-lines']);
    return prepareLifeDateManifest(
      file,
      manifest,
      maxLines,
      cancel.signal,
      (line) => {
        if (line % 50000 === 0) report({ preparing: line });
      },
    );
  }
  const url = z.string().min(1).parse(process.env.DATABASE_URL);
  if (mode === 'status') {
    const { values } = parseArgs({
      args,
      options: { run: { type: 'string' } },
    });
    const run = positiveInt.parse(values.run);
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
    });
    try {
      return await lifeDateRun(db, run);
    } finally {
      await db.$disconnect();
    }
  }
  if (mode !== 'dry-run' && mode !== 'apply')
    throw new Error('Use prepare, dry-run, apply or status');
  const { values } = parseArgs({
    args,
    options: {
      manifest: { type: 'string' },
      batch: { type: 'string', default: '500' },
      batches: { type: 'string', default: mode === 'apply' ? '20' : '10000' },
      'interval-ms': { type: 'string', default: '0' },
      ...(mode === 'apply' ? { resume: { type: 'string' } as const } : {}),
    },
  });
  const options = {
    manifest: resolve(z.string().min(1).parse(values.manifest)),
    batch: positiveInt.max(2000).parse(values.batch),
    batches: positiveInt.max(10000).parse(values.batches),
    intervalMs: z.coerce
      .number()
      .int()
      .min(0)
      .max(60000)
      .parse(values['interval-ms']),
  };
  if (mode === 'apply') {
    const resume =
      values.resume === undefined
        ? undefined
        : positiveInt.parse(values.resume);
    return applyLifeDates(url, options, resume, cancel.signal, report);
  }
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  try {
    return await dryRunLifeDates(db, options, cancel.signal, report);
  } finally {
    await db.$disconnect();
  }
}

void main()
  .then(report)
  .catch((error: unknown) => {
    // Adapter errors can contain connection details.
    const message =
      error instanceof Prisma.PrismaClientKnownRequestError
        ? `Database operation failed (${error.code}). Check the previous run checkpoint before retrying.`
        : error instanceof Prisma.PrismaClientInitializationError
          ? 'Could not connect to the configured database'
          : error instanceof Error
            ? error.message.split('\n')[0]
            : 'Life date command failed';
    console.error(message);
    process.exitCode = 1;
  });
