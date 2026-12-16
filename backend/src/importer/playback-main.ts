import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import {
  playbackManifestSchema,
  runPlaybackManifest,
} from './playback-manifest.js';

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
  return runPlaybackManifest(connectionString, manifest, !!values.apply);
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
