import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import {
  playbackManifestSchema,
  processPlaybackManifest,
} from './playback-manifest.js';
import { withWriter } from './session.js';

async function main() {
  const { values } = parseArgs({
    options: {
      file: { type: 'string' },
      'dry-run': { type: 'boolean' },
      apply: { type: 'boolean' },
    },
  });
  const connectionString = process.env.DATABASE_URL;
  if (!values.file || !connectionString || (values['dry-run'] && values.apply))
    throw new Error('INVALID_ARGUMENTS');
  const raw = await readFile(values.file, 'utf8');
  if (Buffer.byteLength(raw) > 256 * 1024)
    throw new Error('MANIFEST_TOO_LARGE');
  const manifest = playbackManifestSchema.parse(
    JSON.parse(raw.replace(/^\uFEFF/u, '')),
  );
  if (values.apply) {
    return withWriter(connectionString, (write) =>
      write((tx) => processPlaybackManifest(tx, manifest, true)),
    );
  }
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    return await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return processPlaybackManifest(tx, manifest, false);
      },
      { isolationLevel: 'RepeatableRead', timeout: 60_000 },
    );
  } finally {
    await db.$disconnect();
  }
}

main()
  .then((report) => {
    console.log(JSON.stringify(report, null, 2));
    if (report.totals.conflict) process.exitCode = 2;
  })
  .catch((error: unknown) => {
    const message = error instanceof Error ? error.message : '';
    console.error(
      /^[A-Z][A-Z_]+$/u.test(message) ? message : 'PLAYBACK_MANIFEST_FAILED',
    );
    process.exitCode = 1;
  });
