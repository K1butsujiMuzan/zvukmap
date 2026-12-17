import type { Prisma } from '../generated/prisma/client.js';
import { lifeDateRulesVersion } from '../importer/musicbrainz/life-dates.js';

type Tx = Prisma.TransactionClient;

export async function refreshHistoricalArtists(tx: Tx, ids: number[]) {
  if (!ids.length) return;
  await tx.$executeRaw`
    UPDATE artist_catalog_order o
    SET historical_order = next.rank
    FROM (
      SELECT id, artist_historical_order(
        kind, birth_year, death_year, active_from_year, active_to_year
      ) AS rank
      FROM artist WHERE id = ANY(${ids}::integer[])
    ) next
    WHERE o.artist_id = next.id AND o.historical_order IS DISTINCT FROM next.rank
  `;
}

async function lockHistoryCheckpoint(tx: Tx) {
  const [state] = await tx.$queryRaw<HistoryState[]>`
    SELECT historical_high_water AS "highWater",
      historical_last_artist_id AS "lastArtistId"
    FROM artist_catalog_order_state WHERE id = 1 FOR UPDATE NOWAIT
  `;
  return state;
}

type HistoryState = { highWater: number | null; lastArtistId: number };

export async function refreshCatalogHistoryBatch(tx: Tx, batch: number) {
  const state = await lockHistoryCheckpoint(tx);
  let highWater = state.highWater;
  if (highWater === null) {
    const [bound] = await tx.$queryRaw<{ id: number }[]>`
      SELECT coalesce(max(artist_id), 0) AS id FROM artist_catalog_order
    `;
    highWater = bound.id;
    await tx.$executeRaw`
      UPDATE artist_catalog_order_state SET historical_high_water = ${highWater} WHERE id = 1
    `;
  }
  if (state.lastArtistId < highWater) {
    const rows = await tx.$queryRaw<{ id: number }[]>`
      SELECT artist_id AS id FROM artist_catalog_order
      WHERE artist_id > ${state.lastArtistId} AND artist_id <= ${highWater}
      ORDER BY artist_id LIMIT ${batch}
    `;
    await refreshHistoricalArtists(
      tx,
      rows.map(({ id }) => id),
    );
    const lastArtistId = rows.length < batch ? highWater : rows.at(-1)!.id;
    await tx.$executeRaw`
      UPDATE artist_catalog_order_state SET historical_last_artist_id = ${lastArtistId} WHERE id = 1
    `;
    return {
      phase: 'initial',
      processed: rows.length,
      lastArtistId,
      highWater,
    } as const;
  }
  return drainHistoryQueue(tx, batch);
}

export async function drainHistoryQueue(tx: Tx, batch: number) {
  const rows = await tx.$queryRaw<{ id: number; xid: string }[]>`
    SELECT artist_id AS id, changed_xid AS xid FROM artist_catalog_history_dirty
    ORDER BY artist_id LIMIT ${batch} FOR UPDATE SKIP LOCKED
  `;
  if (rows.length) {
    const ids = rows.map(({ id }) => id);
    await refreshHistoricalArtists(tx, ids);
    await tx.$executeRaw`
      DELETE FROM artist_catalog_history_dirty d USING unnest(
        ${ids}::integer[], ${rows.map(({ xid }) => xid)}::text[]
      ) AS batch(id, xid)
      WHERE d.artist_id = batch.id AND d.changed_xid = batch.xid
    `;
  }
  return { phase: 'dirty', processed: rows.length } as const;
}

export async function catalogHistoryStatus(tx: Tx) {
  const [state] = await tx.$queryRaw<
    {
      highWater: number | null;
      lastArtistId: number;
      active: boolean;
      baseReady: boolean;
      revision: number;
      pending: boolean;
      indexReady: boolean;
      completedDateRunId: number | null;
    }[]
  >`
    SELECT historical_high_water AS "highWater",
      historical_last_artist_id AS "lastArtistId", historical_active AS active,
      ready AS "baseReady", revision,
      EXISTS (SELECT 1 FROM artist_catalog_history_dirty) AS pending,
      EXISTS (SELECT 1 FROM pg_index
        WHERE indexrelid = to_regclass('artist_catalog_order_history_page_idx')
          AND indrelid = 'artist_catalog_order'::regclass
          AND indisvalid AND indisready) AS "indexReady",
      (SELECT r.id FROM import_run r
        WHERE r.kind = 'DETAILS' AND r.rules_version = ${lifeDateRulesVersion}
          AND r.state = 'COMPLETED' AND r.stop_code = 'EOF'
          AND r.params->>'coverage' = 'EOF'
        ORDER BY r.id DESC LIMIT 1) AS "completedDateRunId"
    FROM artist_catalog_order_state WHERE id = 1
  `;
  return {
    ...state,
    ready:
      state.baseReady &&
      state.completedDateRunId !== null &&
      state.indexReady &&
      !state.pending &&
      state.highWater !== null &&
      state.lastArtistId >= state.highWater,
  };
}

export async function setCatalogHistoryActive(tx: Tx, active: boolean) {
  await lockHistoryCheckpoint(tx);
  const state = await catalogHistoryStatus(tx);
  if (state.active === active) return;
  if (active && !state.ready)
    throw new Error(
      'Historical ranking requires completed date import and ranking backfill, an empty dates queue and a valid page index',
    );
  await tx.$executeRaw`
    UPDATE artist_catalog_order_state SET historical_active = ${active}, revision = revision + 1
    WHERE id = 1
  `;
}
