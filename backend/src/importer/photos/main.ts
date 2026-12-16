import { parseArgs } from 'node:util';
import { z } from 'zod';
import { runPhotos } from './import.js';
import { Wikimedia } from './wikimedia.js';

async function main() {
  const { values: v } = parseArgs({
    options: {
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
  if (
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
    new Wikimedia(positive.max(100).parse(v['max-requests'])),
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
