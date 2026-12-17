import { mapLinkKinds } from '../analytics/territory-artists.js';
import { Prisma } from '../generated/prisma/client.js';
import { drainHistoryQueue } from './catalog-history.js';

const cis = ['ARM', 'AZE', 'KGZ', 'MDA', 'TJK', 'TKM', 'UZB'];

type Tx = Prisma.TransactionClient;
type State = {
  highWater: number | null;
  lastArtistId: number;
  ready: boolean;
  revision: number;
  metric: string[];
  editorialMbids: string[];
};

export async function catalogOrderState(tx: Tx, lock = false) {
  const [state] = await tx.$queryRaw<State[]>(Prisma.sql`
    SELECT high_water AS "highWater", last_artist_id AS "lastArtistId",
      ready, revision, metric, editorial_mbids AS "editorialMbids"
    FROM artist_catalog_order_state WHERE id = 1 ${lock ? Prisma.sql`FOR UPDATE NOWAIT` : Prisma.empty}
  `);
  return state;
}

async function configureEditorial(tx: Tx, old: string[], next: string[]) {
  if (old.join(',') === next.join(',')) return;
  await tx.$executeRaw`
    INSERT INTO artist_catalog_order_dirty (artist_id, changed_xid)
    SELECT DISTINCT artist_id, pg_current_xact_id()::text FROM artist_external_id
    WHERE source_code = 'musicbrainz' AND namespace = 'artist_mbid'
      AND external_id = ANY(${[...new Set([...old, ...next])]}::text[])
    ORDER BY artist_id
    ON CONFLICT (artist_id) DO UPDATE SET changed_xid = EXCLUDED.changed_xid
  `;
  await tx.$executeRaw`UPDATE artist_catalog_order_state SET editorial_mbids = ${next}::text[] WHERE id = 1`;
}

async function configureMetric(tx: Tx, state: State, requested?: string[]) {
  if (state.metric.length) {
    if (requested && requested.join('\0') !== state.metric.join('\0'))
      throw new Error('The active ranking metric is already configured');
    return state.metric;
  }
  const [first] = await tx.$queryRaw<{ metric: string[] }[]>`
    SELECT ARRAY[source_code, platform, metric_code] AS metric FROM artist_popularity
    ORDER BY source_code, platform, metric_code LIMIT 1
  `;
  if (!first && !requested) return [];
  if (first && !requested) {
    const [other] = await tx.$queryRaw<{ found: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM artist_popularity
      WHERE (source_code, platform, metric_code) > (${first.metric[0]}, ${first.metric[1]}, ${first.metric[2]})) AS found
    `;
    if (other.found)
      throw new Error(
        'Specify one comparable metric with --metric-source, --metric-platform and --metric-code',
      );
  }
  const metric = requested ?? first.metric;
  await tx.$executeRaw`
    UPDATE artist_catalog_order_state SET metric = ${metric}::text[],
      revision = revision + 1 WHERE id = 1
  `;
  return metric;
}

async function recalculate(
  tx: Tx,
  ids: number[],
  editorial: string[],
  metric: string[],
) {
  if (!ids.length) return;
  await tx.$executeRaw`
    INSERT INTO artist_catalog_order (artist_id, tier, popularity_order, editorial_order, missing_facts)
    SELECT a.id, location.tier, coalesce(-p.value, 1), coalesce(ed.position, 2147483647),
      3 - (EXISTS (SELECT 1 FROM release_group_artist r WHERE r.artist_id = a.id))::int
        - (EXISTS (SELECT 1 FROM recording_artist r WHERE r.artist_id = a.id))::int
        - (EXISTS (SELECT 1 FROM artist_genre r WHERE r.artist_id = a.id))::int
    FROM artist a
    CROSS JOIN LATERAL (
      SELECT coalesce(min(CASE
        WHEN country.map_id = 'RUS' THEN 0
        WHEN country.map_id IN ('BLR', 'KAZ') THEN 1
        WHEN country.map_id = ANY(${cis}::text[]) THEN 2
        ELSE 3 END), 4) AS tier
      FROM artist_geo g JOIN geo_area area ON area.id = g.area_id
      JOIN geo_area country ON country.id = CASE WHEN area.kind = 'COUNTRY' THEN area.id ELSE area.country_id END
      WHERE g.artist_id = a.id AND g.kind = ANY(${mapLinkKinds}::text[])
    ) location
    CROSS JOIN LATERAL (
      SELECT min(array_position(${editorial}::text[], e.external_id)) AS position
      FROM artist_external_id e WHERE e.artist_id = a.id
        AND e.source_code = 'musicbrainz' AND e.namespace = 'artist_mbid'
    ) ed
    LEFT JOIN artist_popularity p ON p.artist_id = a.id
      AND (p.source_code, p.platform, p.metric_code) = (${metric[0] ?? null}, ${metric[1] ?? null}, ${metric[2] ?? null})
    WHERE a.id = ANY(${ids}::integer[])
    ORDER BY a.id
    ON CONFLICT (artist_id) DO UPDATE SET tier = EXCLUDED.tier,
      popularity_order = EXCLUDED.popularity_order, editorial_order = EXCLUDED.editorial_order,
      missing_facts = EXCLUDED.missing_facts
    WHERE (artist_catalog_order.tier, artist_catalog_order.popularity_order,
      artist_catalog_order.editorial_order, artist_catalog_order.missing_facts)
      IS DISTINCT FROM (EXCLUDED.tier, EXCLUDED.popularity_order, EXCLUDED.editorial_order, EXCLUDED.missing_facts)
  `;
}

export async function refreshCatalogOrderBatch(
  tx: Tx,
  batch: number,
  editorial: string[],
  requestedMetric?: string[],
) {
  const state = await catalogOrderState(tx, true);
  const historical = await drainHistoryQueue(tx, batch);
  await configureEditorial(tx, state.editorialMbids, editorial);
  const metric = await configureMetric(tx, state, requestedMetric);
  let highWater = state.highWater;
  if (highWater === null) {
    const [bound] = await tx.$queryRaw<
      { id: number }[]
    >`SELECT coalesce(max(id), 0) AS id FROM artist`;
    highWater = bound.id;
    await tx.$executeRaw`UPDATE artist_catalog_order_state SET high_water = ${highWater} WHERE id = 1`;
  }
  if (state.lastArtistId < highWater) {
    const rows = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM artist WHERE id > ${state.lastArtistId} AND id <= ${highWater} ORDER BY id LIMIT ${batch}
    `;
    await recalculate(
      tx,
      rows.map(({ id }) => id),
      editorial,
      metric,
    );
    const lastArtistId = rows.length < batch ? highWater : rows.at(-1)!.id;
    await tx.$executeRaw`UPDATE artist_catalog_order_state SET last_artist_id = ${lastArtistId} WHERE id = 1`;
    return {
      phase: 'initial',
      processed: rows.length,
      lastArtistId,
      highWater,
    } as const;
  }
  const dirty = await tx.$queryRaw<{ id: number; xid: string }[]>`
    SELECT artist_id AS id, changed_xid AS xid FROM artist_catalog_order_dirty ORDER BY artist_id LIMIT ${batch}
  `;
  await recalculate(
    tx,
    dirty.map(({ id }) => id),
    editorial,
    metric,
  );
  if (dirty.length) {
    await tx.$executeRaw`
      DELETE FROM artist_catalog_order_dirty d USING unnest(
        ${dirty.map(({ id }) => id)}::integer[], ${dirty.map(({ xid }) => xid)}::text[]
      ) AS batch(id, xid) WHERE d.artist_id = batch.id AND d.changed_xid = batch.xid
    `;
  }
  return {
    phase: 'dirty',
    processed: dirty.length + historical.processed,
  } as const;
}

export async function activateCatalogOrder(tx: Tx) {
  const state = await catalogOrderState(tx, true);
  if (state.ready) return;
  const [pending] = await tx.$queryRaw<{ found: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM artist_catalog_order_dirty) AS found
  `;
  if (
    state.highWater === null ||
    state.lastArtistId < state.highWater ||
    pending.found
  )
    throw new Error('Initial ranking or queued changes are still pending');
  await tx.$executeRaw`UPDATE artist_catalog_order_state SET ready = true WHERE id = 1`;
}
