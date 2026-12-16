// Offline CAA candidates only. Deliberately has no database connection.
import {
  createReadStream,
  readFileSync,
  writeFileSync,
  existsSync,
  renameSync,
  mkdirSync,
  statSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';

const [archive, directory, sample] = process.argv.slice(2);
const limit = sample === undefined ? Infinity : Number(sample);
if (!(limit > 0) || (sample && !Number.isSafeInteger(limit)))
  throw Error('Invalid sample');
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const albums = new Map();
const hash = createHash('sha256');
for await (const line of createInterface({
  input: createReadStream('albums.tsv'),
  crlfDelay: Infinity,
})) {
  const [id, tier, ...rest] = line.split('\t');
  if (!uuid.test(id) || !/^[123]$/.test(tier) || rest.length || albums.has(id))
    throw Error('Invalid catalog');
  albums.set(id, tier);
  hash.update(line + '\n');
}
if (!albums.size) throw Error('Empty catalog');
mkdirSync(directory, { recursive: true });
const { size, mtimeMs } = statSync(archive);
const source = JSON.stringify({
  archive,
  size,
  mtimeMs,
  sample,
  albums: hash.digest('hex'),
  version: 1,
  provider: 'Cover Art Archive via MusicBrainz Release JSON',
});
const meta = directory + '/source.json';
if (!existsSync(meta)) writeFileSync(meta, source, { flag: 'wx' });
if (readFileSync(meta, 'utf8') !== source) throw Error('Snapshot changed');
const state = directory + '/cursor.json';
const cursor = existsSync(state)
  ? JSON.parse(readFileSync(state, 'utf8'))
  : {
      lines: 0,
      parts: 0,
      matched: 0,
      invalid: 0,
      noFront: 0,
      outside: 0,
      done: false,
    };
if (cursor.done) {
  console.log(cursor);
  process.exit(0);
}
let lines = 0,
  rows = '',
  rejects = '',
  stopping = false;
function atomic(path, data) {
  writeFileSync(path + '.tmp', data, { flush: true });
  renameSync(path + '.tmp', path);
}
function save(done) {
  if (lines > cursor.lines) {
    const prefix = directory + '/' + String(cursor.parts).padStart(6, '0');
    atomic(prefix + '.tsv', rows);
    atomic(prefix + '.rejects', rejects);
    cursor.parts++;
    rows = rejects = '';
  }
  cursor.lines = lines;
  cursor.done = done;
  atomic(state, JSON.stringify(cursor));
  console.log(new Date().toISOString(), JSON.stringify(cursor));
}
const tar = spawn('bsdtar', ['-xOf', archive, 'mbdump/release'], {
  stdio: ['ignore', 'pipe', 'inherit'],
});
const finished = once(tar, 'close');
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    stopping = true;
    tar.kill();
  });
try {
  for await (const line of createInterface({
    input: tar.stdout,
    crlfDelay: Infinity,
  })) {
    if (stopping) break;
    if (++lines <= cursor.lines) continue;
    let r;
    try {
      r = JSON.parse(line);
    } catch {
      r = null;
    }
    const group = r?.['release-group']?.id,
      art = r?.['cover-art-archive'];
    if (
      !uuid.test(group) ||
      !uuid.test(r?.id) ||
      typeof art?.front !== 'boolean' ||
      typeof art.darkened !== 'boolean'
    ) {
      cursor.invalid++;
      rejects += lines + '\tinvalid_id_or_art\n';
    } else if (!art.front || art.darkened) cursor.noFront++;
    else if (!albums.has(group)) cursor.outside++;
    else {
      rows += albums.get(group) + '\t' + group + '\t' + r.id + '\n';
      cursor.matched++;
    }
    if (lines - cursor.lines >= 25000) save(false);
    if (lines === limit) {
      tar.kill();
      break;
    }
  }
  const [code] = await finished;
  if (stopping) process.exitCode = 2;
  else if (!lines || lines < cursor.lines || (code !== 0 && lines !== limit))
    throw Error('Incomplete archive');
  else save(true);
} finally {
  tar.kill();
}
