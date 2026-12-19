import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { nameKey } from '../../common/name-key.js';
import { artistSchema } from '../../integrations/musicbrainz/dto.js';
import { normalizeArtist } from '../../integrations/musicbrainz/normalize.js';

const tar = process.platform === 'win32' ? 'tar.exe' : 'bsdtar';
export async function identity(file: string) {
  const s = await stat(file);
  if (!s.isFile()) throw new Error('INVALID_FILE');
  return [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join('/');
}
export async function snapshot(file: string, signal: AbortSignal) {
  const before = await identity(file);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file, { signal }))
    hash.update(chunk as Buffer);
  const metadata = await archiveMetadata(file, signal);
  if (before !== (await identity(file))) throw new Error('INPUT_CHANGED');
  return { before, sha256: hash.digest('hex'), metadata };
}

export async function archiveMetadata(file: string, signal: AbortSignal) {
  if (!file.endsWith('.tar.xz')) return null;
  const { stdout } = await promisify(execFile)(
    tar,
    [
      '-xOqf',
      resolve(file),
      'TIMESTAMP',
      'REPLICATION_SEQUENCE',
      'SCHEMA_SEQUENCE',
    ],
    { signal, maxBuffer: 1024 },
  );
  const match =
    /^(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?\+00)\r?\n(\d+)\r?\n(\d+)$/.exec(
      stdout.trim(),
    );
  if (!match || !Number.isFinite(Date.parse(match[1])))
    throw new Error('INVALID_METADATA');
  return { timestamp: match[1], replication: match[2], schema: match[3] };
}

async function* bytes(
  file: string,
  entity: 'artist' | 'area' | 'release-group' | 'recording' | 'release',
  signal: AbortSignal,
) {
  if (!file.endsWith('.tar.xz')) {
    yield* createReadStream(file, { signal }) as AsyncIterable<Buffer>;
    return;
  }
  signal.throwIfAborted();
  const child = spawn(tar, ['-xOqf', resolve(file), 'mbdump/' + entity], {
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  // Linux reports the decompressor separately from Node. Sampling is best effort.
  let peak = 0;
  const pid = child.pid;
  const monitor =
    entity === 'release' && process.platform === 'linux' && pid
      ? setInterval(() => {
          void readFile('/proc/' + pid + '/status', 'utf8')
            .then((data) => {
              const rss = Number(/^VmHWM:\s+(\d+)/m.exec(data)?.[1] ?? 0);
              peak = Math.max(peak, rss);
            })
            .catch(() => {});
        }, 1000).unref()
      : undefined;
  const closed = new Promise<boolean>((done) => {
    child.once('error', () => done(false));
    child.once('close', (code) => done(code === 0));
  });
  const stop = () => {
    child.kill();
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    yield* child.stdout as AsyncIterable<Buffer>;
    signal.throwIfAborted();
    if (!(await closed)) throw new Error('ARCHIVE_ERROR');
  } finally {
    if (monitor) {
      clearInterval(monitor);
      if (peak) console.error(JSON.stringify({ tarPeakKiB: peak }));
    }
    signal.removeEventListener('abort', stop);
    child.stdout.destroy();
    if (child.exitCode === null) stop();
    await closed;
  }
}

type Entity = 'artist' | 'area' | 'release-group' | 'recording' | 'release';
export const releaseLineTooLarge = Symbol('RELEASE_LINE_TOO_LARGE');
export const recordingLineTooLarge = Symbol('RECORDING_LINE_TOO_LARGE');

async function* readLines<T>(
  file: string,
  signal: AbortSignal,
  entity: Entity,
  maxLine: number,
  oversized: T,
) {
  let pieces: Buffer[] = [];
  let size = 0;
  let discarding = false;
  const decoder = new TextDecoder('utf8', { fatal: true });
  function decode() {
    if (discarding) return oversized;
    try {
      return decoder.decode(Buffer.concat(pieces, size));
    } catch {
      return null;
    }
  }
  for await (const chunk of bytes(file, entity, signal)) {
    let start = 0;
    while (start < chunk.length) {
      signal.throwIfAborted();
      const end = chunk.indexOf(10, start);
      if (!discarding) {
        const partEnd = end === -1 ? chunk.length : end;
        size += partEnd - start;
        if (size > maxLine) {
          discarding = true;
          pieces = [];
        } else {
          pieces.push(chunk.subarray(start, partEnd));
        }
      }
      if (end === -1) break;
      yield decode();
      size = 0;
      pieces = [];
      discarding = false;
      start = end + 1;
    }
  }
  signal.throwIfAborted();
  if (size || discarding) yield decode();
}

export function lines(
  file: string,
  signal: AbortSignal,
  entity: Exclude<Entity, 'release'> = 'artist',
) {
  return readLines(file, signal, entity, 16 * 1024 * 1024, null);
}

export function releaseLines(file: string, signal: AbortSignal) {
  return readLines<typeof releaseLineTooLarge>(
    file,
    signal,
    'release',
    32 * 1024 * 1024,
    releaseLineTooLarge,
  );
}

export function recordingLines(file: string, signal: AbortSignal) {
  return readLines<typeof recordingLineTooLarge>(
    file,
    signal,
    'recording',
    16 * 1024 * 1024,
    recordingLineTooLarge,
  );
}

const basic = artistSchema.omit({ tags: true, genres: true }).extend({
  relations: artistSchema.shape.relations
    .unwrap()
    .unwrap()
    .element.pick({
      type: true,
      direction: true,
      'target-type': true,
      artist: true,
    })
    .array()
    .nullish(),
});
export function parseArtist(line: string | null) {
  if (line === null) return 'INVALID_ENCODING_OR_SIZE';
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return 'INVALID_JSON';
  }
  const parsed = basic.safeParse(value);
  if (!parsed.success) return 'INVALID_ARTIST';
  const a = normalizeArtist(parsed.data);
  if (
    [
      a.name,
      a.disambiguation,
      ...(a.aliases ?? []).flatMap((x) => [x.name, x.locale]),
    ].some(
      (s) =>
        s?.includes('\0') ||
        (s && Buffer.byteLength(nameKey(s)) > 1024) ||
        (s && Buffer.byteLength(s) > 1024),
    )
  )
    return 'INVALID_TEXT';
  return a;
}
export { nameKey };
