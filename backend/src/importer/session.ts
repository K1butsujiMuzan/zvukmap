import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';

export const importLockKey = 0x4d555349434d4150n;
export type Tx = Prisma.TransactionClient;

export async function withWriter<T>(
  connectionString: string,
  work: (
    write: <R>(fn: (tx: Tx) => Promise<R>, timeout?: number) => Promise<R>,
    lost: AbortSignal,
  ) => Promise<T>,
) {
  const lost = new AbortController();
  let connected = false;
  const pool = new Pool({
    connectionString,
    max: 1,
    idleTimeoutMillis: 0,
    connectionTimeoutMillis: 5000,
    // max=1 limits concurrency but would still allow pg to replace a lost session.
    onConnect(client) {
      if (connected) throw new Error('SESSION_LOST');
      connected = true;
      client.once('end', () => lost.abort());
    },
  });
  pool.on('error', () => lost.abort());
  const db = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    const [lock] = await db.$queryRaw<
      { pid: number; ok: boolean }[]
    >`SELECT pg_backend_pid() pid, pg_try_advisory_lock(${importLockKey}::bigint) ok`;
    if (!lock.ok) throw new Error('WRITER_BUSY');
    return await work(async (fn, timeout = 60000) => {
      lost.signal.throwIfAborted();
      return db.$transaction(
        async (tx) => {
          const [check] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT EXISTS(
              SELECT FROM pg_locks
              WHERE locktype='advisory' AND mode='ExclusiveLock' AND granted
                AND pid=pg_backend_pid() AND pid=${lock.pid}
                AND classid::bigint=(${importLockKey}::bigint >> 32)
                AND objid::bigint=(${importLockKey}::bigint & 4294967295)
                AND objsubid=1
            ) ok`;
          if (!check.ok) throw new Error('SESSION_LOST');
          return fn(tx);
        },
        { timeout },
      );
    }, lost.signal);
  } finally {
    await db.$disconnect();
    await pool.end();
  }
}
