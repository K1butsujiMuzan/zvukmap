import { z } from 'zod';
import { lines, snapshot } from './input.js';

export const maxFacts = 8192;
const mbid = z.uuid().toLowerCase();
const schema = z.object({
  id: mbid,
  title: z
    .string()
    .trim()
    .min(1)
    .refine((s) => !/[\0\p{Surrogate}]/u.test(s))
    .nullish(),
  length: z.unknown().optional(),
  isrcs: z.unknown().optional(),
  'artist-credit': z.unknown().optional(),
});
const credit = z.object({ artist: z.object({ id: mbid }) });
export function parseRecording(line: string | null) {
  if (line === null) return { kind: 'invalid' } as const;
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return { kind: 'invalid' } as const;
  }
  const row = normalizeRecording(raw);
  if (row.kind !== 'recording') return row;
  if (!row.title) return { kind: 'invalid' } as const;
  return { ...row, title: row.title };
}
export function normalizeRecording(raw: unknown) {
  if (raw && typeof raw === 'object' && 'video' in raw && raw.video === true)
    return { kind: 'video' } as const;
  const result = schema.safeParse(raw);
  if (!result.success) return { kind: 'invalid' } as const;
  const r = result.data;
  const artists: unknown[] = Array.isArray(r['artist-credit'])
    ? r['artist-credit']
    : [];
  const codes: unknown[] = Array.isArray(r.isrcs) ? r.isrcs : [];
  if (artists.length + codes.length > maxFacts)
    return { kind: 'oversize', mbid: r.id } as const;
  const credits: string[] = [],
    isrcs = new Set<string>();
  let badCredits = Number(!artists.length),
    badIsrc = Number(r.isrcs != null && !Array.isArray(r.isrcs));
  for (const item of artists) {
    const parsed = credit.safeParse(item);
    if (parsed.success) credits.push(parsed.data.artist.id);
    else badCredits++;
  }
  for (const item of codes) {
    const code = typeof item === 'string' ? item.trim() : '';
    if (/^[a-zA-Z]{2}[a-zA-Z0-9]{3}[0-9]{7}$/.test(code))
      isrcs.add(code.toUpperCase());
    else badIsrc++;
  }
  const duration =
    typeof r.length === 'number' &&
    Number.isInteger(r.length) &&
    r.length > 0 &&
    r.length <= 2147483647
      ? r.length
      : null;
  return {
    kind: 'recording' as const,
    mbid: r.id,
    title: r.title,
    duration,
    badDuration: r.length != null && duration === null,
    credits,
    isrcs: [...isrcs],
    badCredits,
    badIsrc,
  };
}
export type RecordingRow = ReturnType<typeof parseRecording>;
export async function analyzeRecordings(
  file: string,
  limit: number | null,
  signal: AbortSignal,
) {
  const { sha256, metadata } = await snapshot(file, signal);
  const summary = {
    read: 0,
    invalid: 0,
    oversize: 0,
    video: 0,
    recording: 0,
    multiple: 0,
    withDuration: 0,
    withIsrc: 0,
    invalidDuration: 0,
    invalidCredits: 0,
    invalidIsrc: 0,
  };
  for await (const line of lines(file, signal, 'recording')) {
    const row = parseRecording(line);
    summary[row.kind]++;
    if (row.kind === 'recording') {
      summary.multiple += Number(row.credits.length > 1);
      summary.withDuration += Number(row.duration !== null);
      summary.withIsrc += Number(row.isrcs.length > 0);
      summary.invalidDuration += Number(row.badDuration);
      summary.invalidCredits += row.badCredits;
      summary.invalidIsrc += row.badIsrc;
    }
    if (++summary.read === limit) break;
  }
  return {
    sha256,
    metadata,
    summary,
    stopCode: summary.read === limit ? 'LIMIT' : 'EOF',
  };
}
