import { z } from 'zod';
import { normalizeRecording, maxFacts } from './recording.js';
import { firstYear, kinds } from './release-group.js';
import { releaseLineTooLarge } from './input.js';

const uuid = z.uuid().toLowerCase();
function obj(x: unknown): Record<string, unknown> {
  return x && typeof x === 'object' && !Array.isArray(x)
    ? (x as Record<string, unknown>)
    : {};
}
function name(x: unknown) {
  return typeof x === 'string' && !/[\0\p{Surrogate}]/u.test(x)
    ? x.trim() || null
    : null;
}
function integer(x: unknown, min: number) {
  return typeof x === 'number' &&
    Number.isInteger(x) &&
    x >= min &&
    x <= 2147483647
    ? x
    : null;
}
function credits(x: unknown) {
  const ids: string[] = [];
  if (Array.isArray(x))
    for (const item of x) {
      const id = uuid.safeParse(obj(obj(item).artist).id).data;
      if (id) ids.push(id);
    }
  return ids;
}
type Audio = Extract<
  ReturnType<typeof normalizeRecording>,
  { kind: 'recording' }
>;
export type Track = {
  medium: number;
  position: number;
  track: string | null;
  number: string | null;
  title: string | null;
  duration: number | null;
  rec: Audio;
};
export function parseRelease(line: string | null | typeof releaseLineTooLarge) {
  const stats = {
    videosSkipped: 0,
    dataSkipped: 0,
    pregaps: 0,
    dataAudio: 0,
    creditCount: 0,
    isrcCount: 0,
    badDates: 0,
    badCredits: 0,
    badIsrc: 0,
    badDurations: 0,
  };
  function reject(
    error:
      | 'invalid'
      | 'positions'
      | 'oversize'
      | 'noAudio'
      | 'RELEASE_LINE_TOO_LARGE',
    id?: string,
  ) {
    return { error, stats, id, tracks: undefined };
  }
  if (line === releaseLineTooLarge) return reject('RELEASE_LINE_TOO_LARGE');
  if (!line) return reject('invalid');
  let r: Record<string, unknown>;
  try {
    r = obj(JSON.parse(line));
  } catch {
    return reject('invalid');
  }
  const id = uuid.safeParse(r.id).data,
    title = name(r.title);
  if (!id || !title || !Array.isArray(r.media)) return reject('invalid', id);
  const g = obj(r['release-group']),
    gid = uuid.safeParse(g.id).data;
  const count = (x: unknown) => (Array.isArray(x) ? x.length : 0);
  stats.creditCount = count(r['artist-credit']) + count(g['artist-credit']);
  if (stats.creditCount > 65536 || r.media.length > 20000)
    return reject('oversize', id);
  const direct = credits(r['artist-credit']),
    groupCredits = gid ? credits(g['artist-credit']) : [];
  stats.badCredits = stats.creditCount - direct.length - groupCredits.length;
  const year = firstYear(r.date),
    gy = firstYear(g['first-release-date']);
  stats.badDates = Number(year === undefined) + Number(gy === undefined);
  const group = gid
    ? {
        mbid: gid,
        title: name(g.title),
        kind: kinds.get(name(g['primary-type']) ?? '') ?? null,
        year: gy ?? null,
        credits: groupCredits,
      }
    : null;
  const tracks: Track[] = [],
    slots = new Set<string>(),
    ids = new Set<string>();
  let total = 0;
  for (const value of r.media) {
    const m = obj(value),
      medium = integer(m.position, 1);
    if (
      !medium ||
      !Array.isArray(m.tracks) ||
      (m['track-count'] != null && m['track-count'] !== m.tracks.length)
    )
      return reject('positions', id);
    const data = m['data-tracks'];
    if (data != null && !Array.isArray(data)) return reject('positions', id);
    const lists = [
      ['main', m.tracks],
      ['pregap', m.pregap == null ? [] : [m.pregap]],
      ['data', Array.isArray(data) ? data : []],
    ] as const;
    for (const [type, items] of lists) {
      total += items.length;
      if (total > 20000) return reject('oversize', id);
      for (const item of items) {
        const t = obj(item),
          rec = obj(t.recording);
        if (rec.video === true) {
          stats.videosSkipped++;
          continue;
        }
        if (
          type === 'data' &&
          (rec.video !== false || !uuid.safeParse(rec.id).success)
        ) {
          stats.dataSkipped++;
          continue;
        }
        const position = integer(t.position, 0),
          track = uuid.safeParse(t.id).data ?? null;
        const slot = medium + '/' + position;
        if (
          position === null ||
          (type === 'pregap' && position !== 0) ||
          slots.has(slot) ||
          (track && ids.has(track)) ||
          (t.id != null && !track)
        )
          return reject('positions', id);
        slots.add(slot);
        if (track) ids.add(track);
        const n = count(rec['artist-credit']),
          codes = count(rec.isrcs);
        stats.creditCount += n;
        stats.isrcCount += codes;
        if (
          n + codes > maxFacts ||
          stats.creditCount > 65536 ||
          stats.isrcCount > 65536
        )
          return reject('oversize', id);
        const audio = normalizeRecording(rec);
        if (audio.kind !== 'recording') return reject('positions', id);
        const duration = integer(t.length, 1);
        stats.badDurations +=
          Number(t.length != null && !duration) + Number(audio.badDuration);
        stats.badCredits += audio.badCredits;
        stats.badIsrc += audio.badIsrc;
        if (type === 'data') stats.dataAudio++;
        if (type === 'pregap') stats.pregaps++;
        tracks.push({
          medium,
          position,
          track,
          number: name(t.number),
          title: name(t.title),
          duration,
          rec: audio,
        });
      }
    }
  }
  if (!tracks.length) return reject('noAudio', id);
  return {
    id,
    title,
    year: year ?? null,
    group,
    credits: direct,
    error: undefined,
    tracks,
    stats,
  };
}
export type Row = ReturnType<typeof parseRelease>;
export type Edition = Extract<Row, { tracks: Track[] }>;
