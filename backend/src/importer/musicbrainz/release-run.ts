import { statfs } from 'node:fs/promises';
import { delimiter, isAbsolute } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { detailRunner } from './detail-run.js';
import { initial, processBatch } from './release-batch.js';
import { parseRelease, type Row } from './release.js';
import { releaseLines, releaseLineTooLarge, snapshot } from './input.js';

export async function checkDisk() {
  const paths = process.env.MB_PG_PATHS?.split(delimiter);
  const reserve = Number(process.env.MB_RESERVE_GIB ?? 30);
  if (
    !paths?.length ||
    !paths.every(isAbsolute) ||
    !Number.isFinite(reserve) ||
    reserve <= 0
  )
    throw new Error('DISK_CHECK_FAILED');
  for (const path of paths) {
    const s = await statfs(path).catch(() => null);
    if (!s || s.bsize <= 0 || s.bavail < 0)
      throw new Error('DISK_CHECK_FAILED');
    if (s.bsize * s.bavail < reserve * 2 ** 30)
      throw new Error('LOW_DISK_SPACE');
  }
}
const runner = detailRunner(
  'release',
  'mb-release-1',
  initial,
  parseRelease,
  processBatch,
  (r) => r.tracks?.length ?? 0,
  2000,
  {
    weight: (r) => [r.stats.creditCount, r.stats.isrcCount],
    check: checkDisk,
    oversizedRow: () => parseRelease(releaseLineTooLarge),
  },
);
export const importReleases = runner.runImport;
export const loadReleases = runner.load;
export async function analyzeReleases(
  file: string,
  limit: number,
  signal: AbortSignal,
  countries: string[],
  url?: string,
) {
  const { sha256, metadata } = await snapshot(file, signal);
  const db = url
    ? new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) })
    : null;
  let c = { ...initial },
    rows: Row[] = [],
    bytes = 0,
    tracks = 0,
    credits = 0,
    codes = 0,
    maxBytes = 0;
  const params = { countries, observedAt: '', limit: null };
  async function flush() {
    c = db
      ? await db.$transaction(
          async (tx) => {
            await tx.$executeRawUnsafe('SET TRANSACTION READ ONLY');
            return processBatch(tx, null, c, rows, params);
          },
          { isolationLevel: 'RepeatableRead', timeout: 60000 },
        )
      : await processBatch(null, null, c, rows, params);
    rows = [];
    bytes = tracks = credits = codes = 0;
  }
  try {
    for await (const line of releaseLines(file, signal)) {
      const row = parseRelease(line),
        size = typeof line === 'string' ? Buffer.byteLength(line) : 0,
        n = row.tracks?.length ?? 0;
      maxBytes = Math.max(maxBytes, size);
      if (
        rows.length &&
        (rows.length >= 100 ||
          bytes + size > 8 * 2 ** 20 ||
          tracks + n > 2000 ||
          credits + row.stats.creditCount > 8192 ||
          codes + row.stats.isrcCount > 8192)
      )
        await flush();
      rows.push(row);
      bytes += size;
      tracks += n;
      credits += row.stats.creditCount;
      codes += row.stats.isrcCount;
      if (c.processed + rows.length >= limit) break;
    }
    if (rows.length) await flush();
    return {
      sha256,
      metadata,
      maxBytes,
      matched: !!db,
      counters: c,
      stopCode: c.processed === limit ? 'LIMIT' : 'EOF',
    };
  } finally {
    await db?.$disconnect();
  }
}
