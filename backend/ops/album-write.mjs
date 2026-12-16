import pg from 'pg';
import {
  createReadStream,
  readFileSync,
  writeFileSync,
  renameSync,
  appendFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';

// This job consumes the validated 2026-12-12 MusicBrainz snapshot only.
const [file, mode] = process.argv.slice(2);
if (!file || !['check', 'apply'].includes(mode))
  throw Error('Expected file and check/apply');
const snapshot = '2026-12-12T11:57:48.890115Z';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const sql = `
WITH input AS (
 SELECT * FROM unnest($1::text[], $2::text[]) AS s(g,r)
), eligible AS (
 SELECT x.release_group_id AS id,i.g,i.r
 FROM input i JOIN release_group_external_id x ON x.external_id=i.g
   AND x.source_code='musicbrainz' AND x.namespace='release_group_mbid'
 JOIN release_group a ON a.id=x.release_group_id AND a.kind='ALBUM'
 LEFT JOIN release_external_id e ON e.source_code='musicbrainz' AND e.namespace='release_mbid' AND e.external_id=i.r
 LEFT JOIN release edition ON edition.id=e.release_id
 WHERE e.release_id IS NULL OR edition.group_id=x.release_group_id
), inserted AS (
 INSERT INTO album_cover(group_id,group_mbid,release_mbid,source,snapshot_at)
 SELECT id,g::uuid,r::uuid,'cover_art_archive',$3::timestamptz FROM eligible
 ON CONFLICT DO NOTHING RETURNING group_id
)
SELECT i.g,i.r,CASE WHEN e.id IS NULL THEN 'missing_or_conflicting_link'
 WHEN n.group_id IS NOT NULL THEN 'inserted'
 WHEN a.group_mbid=i.g::uuid AND a.release_mbid=i.r::uuid THEN 'existing'
 ELSE 'conflicting_cover' END AS result
FROM input i LEFT JOIN eligible e USING(g,r)
LEFT JOIN inserted n ON n.group_id=e.id
LEFT JOIN album_cover a ON a.group_id=e.id`;
async function digest() {
  const hash = createHash('sha256');
  for await (const buf of createReadStream(file)) hash.update(buf);
  return hash.digest('hex');
}
async function run() {
  const hash = await digest();
  const path = file + '.progress';
  let state = { hash, position: 0, inserted: 0, existing: 0, skipped: 0 };
  if (mode === 'apply') {
    try {
      state = JSON.parse(readFileSync(path, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    if (state.hash !== hash) throw Error('File changed');
  }
  const db = new pg.Client({
    connectionString: process.env.DATABASE_URL,
    application_name: 'album-cover-036',
    statement_timeout: 3000,
    lock_timeout: 300,
  });
  await db.connect();
  let stop = false;
  process.on('SIGTERM', () => {
    stop = true;
  });
  process.on('SIGINT', () => {
    stop = true;
  });
  try {
    if (mode === 'check') await db.query('BEGIN');
    const batch = [];
    async function flush() {
      if (!batch.length) return;
      for (let retry = 0; ; retry++) {
        try {
          const { rows } = await db.query(sql, [
            batch.map((x) => x[1]),
            batch.map((x) => x[2]),
            snapshot,
          ]);
          if (rows.length !== batch.length) throw Error('Inconsistent join');
          for (const row of rows) {
            if (row.result === 'inserted' || row.result === 'existing')
              state[row.result]++;
            else {
              state.skipped++;
              if (mode === 'apply')
                appendFileSync(file + '.skips', JSON.stringify(row) + '\n');
            }
          }
          break;
        } catch (e) {
          if (
            mode === 'check' ||
            !['55P03', '40P01', '40001'].includes(e.code) ||
            retry >= 2
          )
            throw e;
          await delay(1000 * (retry + 1));
        }
      }
      state.position += batch.length;
      if (mode === 'apply') {
        writeFileSync(path + '.tmp', JSON.stringify(state), { flush: true });
        renameSync(path + '.tmp', path);
      }
      if (state.position % 10000 === 0) console.log(JSON.stringify(state));
      batch.length = 0;
      await delay(200);
    }
    let n = 0,
      previous = '';
    for await (const line of createInterface({
      input: createReadStream(file),
      crlfDelay: Infinity,
    })) {
      if (stop) break;
      const [tier, g, r, url, ...rest] = line.split('\t');
      if (
        !/^[123]$/.test(tier) ||
        !uuid.test(g) ||
        !uuid.test(r) ||
        rest.length ||
        url !== 'https://coverartarchive.org/release/' + r + '/front-500' ||
        tier + g <= previous
      )
        throw Error('Invalid candidate at line ' + (n + 1));
      previous = tier + g;
      if (++n <= state.position) continue;
      batch.push([tier, g, r]);
      if (batch.length === 250) await flush();
    }
    if (stop) {
      process.exitCode = 2;
      return;
    }
    await flush();
    if (!n || state.position !== n) throw Error('Incomplete file');
    console.log(mode, JSON.stringify(state));
  } finally {
    if (mode === 'check') await db.query('ROLLBACK');
    await db.end();
  }
}
run().catch((e) => {
  console.error(e.code ?? e.message);
  process.exitCode = 1;
});
