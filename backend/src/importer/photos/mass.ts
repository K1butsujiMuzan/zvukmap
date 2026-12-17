import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { z } from 'zod';
import { withWriter, type Tx } from '../session.js';
import { Links, namespace, type Candidate } from './identity.js';
import { processBatch } from './import.js';
import { Wikimedia } from './wikimedia.js';
import {
  prepare,
  coverage,
  item,
  priority,
  pageSize,
  version,
  type Item,
} from './snapshot.js';

const key = (runId: number, ordinal = 1) => ({
  runId_ordinal: { runId, ordinal },
});
const cursorSchema = z.object({
  position: z.int().nonnegative(),
  total: z.int().nonnegative(),
  retryAt: z.number().nonnegative(),
});
async function load(db: Tx, runId: number) {
  const scope = await db.importScope.findUnique({
    where: key(runId),
    include: { run: true },
  });
  if (
    !scope ||
    scope.run.rulesVersion !== version ||
    scope.scopeKey !== 'photos'
  )
    throw Error('INVALID_PHOTO_RUN');
  const cursor = cursorSchema.parse(scope.cursor);
  const counters = z
    .record(z.string(), z.int().nonnegative())
    .parse(scope.counters);
  const { ids, dump } = z
    .object({ ids: z.array(z.uuid()), dump: z.unknown() })
    .parse(scope.run.params);
  return {
    cursor,
    counters,
    ids,
    dump,
    state: scope.run.state,
    stopCode: scope.run.stopCode,
    updatedAt: scope.updatedAt,
  };
}

export async function current(db: Tx, items: Item[]) {
  const artistId = { in: items.map((r) => r.id) };
  const existing = await db.artistResource.findMany({
    where: { artistId, kind: 'IMAGE' },
    select: { artistId: true },
  });
  const external = await db.artistExternalId.findMany({
    where: { artistId, namespace: { in: [namespace, 'artist_mbid'] } },
    select: {
      artistId: true,
      sourceCode: true,
      namespace: true,
      externalId: true,
    },
  });
  const rows: Candidate[] = [];
  const links = new Links();
  for (const r of items) {
    if (existing.some((i) => i.artistId === r.id)) continue;
    const own = external.filter((e) => e.artistId === r.id);
    const mbids = own.filter((e) => e.namespace === 'artist_mbid');
    if (
      mbids.length !== 1 ||
      mbids[0].sourceCode !== 'musicbrainz' ||
      mbids[0].externalId !== r.mbid
    )
      throw Error('SNAPSHOT_IDENTITY_CHANGED');
    if (r.direct !== null) links.add(r.mbid, r.direct);
    const stored =
      own.find((e) => e.namespace === namespace && e.sourceCode === 'wikidata')
        ?.externalId ?? null;
    rows.push({
      artistId: r.id,
      mbid: r.mbid,
      stored,
      country: r.tier === 2 ? 'RU' : null,
    });
  }
  return { rows, links };
}

export type MassOptions = {
  actionApi?: boolean;
  apply: boolean;
  resume?: number;
  status?: number;
  stats?: boolean;
  priority?: string;
  file?: string;
  limit: number;
  batch: number;
  maxRequests: number;
  seconds: number;
  interval: number;
};
export async function mass(
  url: string,
  o: MassOptions,
  stop: AbortSignal,
  send: typeof fetch = fetch,
) {
  const started = Date.now();
  const deadline = AbortSignal.timeout(o.seconds * 1000);
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url, max: 2 }),
  });
  try {
    if (o.status) {
      const { ids, ...progress } = await load(db, o.status);
      return {
        runId: o.status,
        ...progress,
        ...(o.stats ? { coverage: await coverage(db, ids) } : {}),
        errors: [],
      };
    }
    const ids = o.resume ? [] : await priority(o.priority);
    if (o.stats)
      return {
        coverage: await coverage(db, ids),
        priorityList: ids.length,
        errors: [],
      };
    return await withWriter(url, async (write, lost) => {
      const signal = AbortSignal.any([stop, deadline, lost]);
      const api = new Wikimedia(
        o.maxRequests,
        send,
        o.interval,
        signal,
        3600000,
        !!o.actionApi,
      );
      const initial = o.resume
        ? undefined
        : await prepare(
            write,
            ids,
            o.file,
            signal,
            o.apply ? undefined : o.limit,
          );
      const runId = o.resume ?? initial!.runId;
      const saved = runId ? await load(db, runId) : undefined;
      if (saved?.state === 'COMPLETED')
        return {
          runId,
          state: saved.state,
          counters: saved.counters,
          cursor: saved.cursor,
          errors: [],
        };
      const cursor = saved?.cursor ?? {
        position: 0,
        total: initial!.rows.length,
        retryAt: 0,
      };
      const counters: Record<string, number> = saved?.counters ?? {};
      const add = (name: string, n: number) => {
        counters[name] = (counters[name] ?? 0) + n;
      };
      const startPosition = cursor.position;
      let requests = 0,
        temporary = 0;
      const errors: string[] = [];
      const output = () => ({
        runId: runId || null,
        apply: o.apply,
        cursor,
        counters,
        errors,
        session: {
          requests: api.count,
          ...api.requests,
          perMinute: Math.round(
            ((cursor.position - startPosition) * 60000) /
              Math.max(1, Date.now() - started),
          ),
        },
      });
      if (runId)
        console.log(JSON.stringify({ runId, cursor, dump: saved?.dump }));
      if (cursor.retryAt > Date.now())
        return { ...output(), errors: ['RETRY_LATER'] };
      if (saved && saved.state !== 'RUNNING')
        await write((tx) =>
          tx.importRun.update({
            where: { id: runId },
            data: { state: 'RUNNING', stopCode: null },
          }),
        );
      async function checkpoint(
        tx: Tx,
        state: string,
        stopCode: string | null,
      ) {
        const now = new Date();
        await tx.importScope.update({
          where: key(runId),
          data: { cursor, counters, state, updatedAt: now },
        });
        await tx.importRun.update({
          where: { id: runId },
          data: {
            state,
            updatedAt: now,
            stopCode,
            finishedAt: state === 'COMPLETED' ? now : null,
          },
        });
      }
      let ordinal = 0,
        page: Item[] = [];
      while (
        cursor.position < cursor.total &&
        !signal.aborted &&
        api.count < o.maxRequests &&
        cursor.position - startPosition < o.limit
      ) {
        const target = 2 + Math.floor(cursor.position / pageSize);
        if (ordinal !== target) {
          ordinal = target;
          if (runId) {
            const chunk = await db.importScope.findUniqueOrThrow({
              where: key(runId, ordinal),
            });
            page = z
              .object({ items: z.array(item).max(pageSize) })
              .parse(chunk.cursor).items;
          } else
            page = initial!.rows.slice(
              (target - 2) * pageSize,
              (target - 1) * pageSize,
            );
        }
        const offset = cursor.position % pageSize;
        const take = Math.min(
          o.batch,
          o.limit - (cursor.position - startPosition),
        );
        const items = page
          .slice(offset, offset + take)
          .filter((r) => r.tier === page[offset].tier);
        if (!items.length) throw Error('INVALID_SNAPSHOT');
        const { rows, links } = await current(db, items);
        const result = await processBatch(
          db,
          rows,
          links,
          api,
          o.apply,
          async (persist, report) => {
            add('requests', api.count - requests);
            requests = api.count;
            add('temporaryErrors', api.temporaryErrors - temporary);
            temporary = api.temporaryErrors;
            if (report.errors.length) {
              errors.push(...report.errors);
              cursor.retryAt = api.retryAt;
              return;
            }
            const commit = async (tx: Tx) => {
              await persist(tx);
              add('processed', rows.length);
              add('existing', items.length - rows.length);
              add('images', report.images);
              add('tier' + items[0].tier, items.length);
              add('withoutEligiblePhoto', rows.length - report.images);
              for (const [reason, n] of Object.entries(report.skips))
                add(reason, n);
              cursor.position += items.length;
              cursor.retryAt = 0;
              if (runId) {
                if (offset + items.length === page.length)
                  await tx.importScope.update({
                    where: key(runId, ordinal),
                    data: { state: 'COMPLETED' },
                  });
                await checkpoint(tx, 'RUNNING', null);
              }
            };
            if (runId) await write(commit);
            else await commit(db);
          },
        );
        if (errors.length) break;
        console.log(
          JSON.stringify({
            ...output(),
            tier: items[0].tier,
            skips: result.skips,
            direct: result.direct,
            stored: result.stored,
            p434: result.p434,
          }),
        );
      }
      const state = cursor.position === cursor.total ? 'COMPLETED' : 'PAUSED';
      const reason = stop.aborted
        ? 'SIGNAL'
        : deadline.aborted
          ? 'DURATION'
          : (errors[0] ??
            (api.count >= o.maxRequests ? 'REQUEST_LIMIT' : 'LIMIT'));
      const stopCode = state === 'PAUSED' ? reason.slice(0, 64) : null;
      if (runId) await write((tx) => checkpoint(tx, state, stopCode));
      return { ...output(), state, stopCode };
    });
  } finally {
    await db.$disconnect();
  }
}
