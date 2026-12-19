import { PrismaPg } from '@prisma/adapter-pg';
import { setTimeout as delay } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';
import { priority } from '../importer/photos/snapshot.js';
import {
  catalogHistoryStatus,
  refreshCatalogHistoryBatch,
  setCatalogHistoryActive,
} from './catalog-history.js';
import {
  activateCatalogOrder,
  catalogOrderState,
  refreshCatalogOrderBatch,
} from './catalog-order-refresh.js';

const databaseFailure = z.object({
  code: z.string().optional(),
  driverAdapterError: z
    .object({ cause: z.object({ originalCode: z.string() }) })
    .optional(),
});

function retryable(error: unknown) {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return false;
  if (error.code === 'P2034') return true;
  const parsed = databaseFailure.safeParse(error.meta);
  if (!parsed.success) return false;
  const code =
    parsed.data.driverAdapterError?.cause.originalCode ?? parsed.data.code;
  return code !== undefined && ['40001', '40P01', '55P03'].includes(code);
}

async function main() {
  const { values } = parseArgs({
    options: {
      batch: { type: 'string', default: '500' },
      batches: { type: 'string', default: '20' },
      'interval-ms': { type: 'string', default: '100' },
      status: { type: 'boolean' },
      activate: { type: 'boolean' },
      'history-status': { type: 'boolean' },
      'history-refresh': { type: 'boolean' },
      'history-activate': { type: 'boolean' },
      'history-rollback': { type: 'boolean' },
      'metric-source': { type: 'string' },
      'metric-platform': { type: 'string' },
      'metric-code': { type: 'string' },
    },
  });
  const connectionString = process.env.DATABASE_URL;
  const mode = [
    'status',
    'activate',
    'history-status',
    'history-refresh',
    'history-activate',
    'history-rollback',
  ] as const;
  if (!connectionString || mode.filter((name) => values[name]).length > 1)
    throw new Error('Invalid arguments or missing DATABASE_URL');
  const requested = [
    values['metric-source'],
    values['metric-platform'],
    values['metric-code'],
  ];
  const metric = requested.every((value) => value === undefined)
    ? undefined
    : z.array(z.string().trim().min(1).max(128)).length(3).parse(requested);
  if (metric && mode.some((name) => values[name]))
    throw new Error('Choose a metric during refresh');
  const batch = z.coerce.number().int().min(1).max(2000).parse(values.batch);
  const batches = z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .parse(values.batches);
  const pause = z.coerce
    .number()
    .int()
    .min(0)
    .max(60000)
    .parse(values['interval-ms']);
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  let stopping = false;
  const stop = () => {
    stopping = true;
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  const write = <T>(work: (tx: Prisma.TransactionClient) => Promise<T>) =>
    db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL lock_timeout = '500ms'`;
        await tx.$executeRaw`SET LOCAL statement_timeout = '10s'`;
        return work(tx);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 15000,
      },
    );

  async function refresh<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await write(work);
      } catch (error) {
        if (attempt === 3 || stopping || !retryable(error)) throw error;
        await delay(attempt * 250);
      }
    }
  }

  try {
    if (values['history-activate'] || values['history-rollback'])
      await refresh((tx) =>
        setCatalogHistoryActive(tx, !!values['history-activate']),
      );
    if (values['history-refresh']) {
      for (let iteration = 0; iteration < batches && !stopping; iteration++) {
        const progress = await refresh((tx) =>
          refreshCatalogHistoryBatch(tx, batch),
        );
        if (iteration % 20 === 0 || !progress.processed)
          console.log(JSON.stringify(progress));
        if (progress.phase === 'dirty' && !progress.processed) break;
        if (pause && !stopping) await delay(pause);
      }
    }
    if (mode.some((name) => name.startsWith('history-') && values[name])) {
      console.log(JSON.stringify(await catalogHistoryStatus(db)));
      return;
    }
    if (values.activate) await write(activateCatalogOrder);
    if (!values.status && !values.activate) {
      const editorial = await priority();
      for (let iteration = 0; iteration < batches && !stopping; iteration++) {
        const progress = await refresh((tx) =>
          refreshCatalogOrderBatch(tx, batch, editorial, metric),
        );
        if (
          iteration === 0 ||
          iteration === batches - 1 ||
          iteration % 20 === 0 ||
          !progress.processed
        )
          console.log(JSON.stringify(progress));
        if (progress.phase === 'dirty' && !progress.processed) break;
        if (pause && !stopping) await delay(pause);
      }
    }
    const { editorialMbids, ...state } = await catalogOrderState(db);
    const [pending] = await db.$queryRaw<{ pending: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM artist_catalog_order_dirty) AS pending
    `;
    console.log(
      JSON.stringify({
        ...state,
        editorialCount: editorialMbids.length,
        ...pending,
      }),
    );
  } finally {
    process.off('SIGINT', stop);
    process.off('SIGTERM', stop);
    await db.$disconnect();
  }
}

void main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'Catalog order refresh failed',
  );
  process.exitCode = 1;
});
