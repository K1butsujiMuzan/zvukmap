import { z } from 'zod';
import { lines, snapshot } from './input.js';
import { specialPurposeMbids } from './catalog.js';

export const various = '89ad4ac3-39f7-470e-963a-56509c546377';
const mbid = z.uuid().toLowerCase();
const schema = z.object({
  id: mbid,
  title: z
    .string()
    .trim()
    .min(1)
    .refine((s) => !s.includes('\0') && !/\p{Surrogate}/u.test(s)),
  'primary-type': z.string().nullish(),
  'secondary-types': z.array(z.string()).default([]),
  'artist-credit': z.array(z.object({ artist: z.object({ id: mbid }) })).min(1),
  'first-release-date': z.unknown().optional(),
});
export const kinds = new Map([
  ['Album', 'ALBUM'],
  ['EP', 'EP'],
  ['Single', 'SINGLE'],
  ['Broadcast', 'OTHER'],
  ['Other', 'OTHER'],
]);
const date = z.iso.date();
export function firstYear(value: unknown) {
  if (value == null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}(-\d{2}(-\d{2})?)?$/.test(value))
    return undefined;
  const year = Number(value.slice(0, 4));
  if (
    !year ||
    (value.length === 7 && !(+value.slice(5) >= 1 && +value.slice(5) <= 12)) ||
    (value.length === 10 && !date.safeParse(value).success)
  )
    return undefined;
  return year;
}
export function parseGroup(line: string | null) {
  if (line === null) return { error: 'INVALID_ENCODING_OR_SIZE' } as const;
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    return { error: 'INVALID_JSON' } as const;
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    const id = mbid.safeParse((raw as { id?: unknown } | null)?.id);
    return {
      error: 'INVALID_GROUP',
      mbid: id.data ?? null,
      field: result.error.issues[0].path.join('.'),
    } as const;
  }
  const g = result.data;
  const year = firstYear(g['first-release-date']);
  return {
    mbid: g.id,
    title: g.title,
    kind: kinds.get(g['primary-type'] ?? '') ?? null,
    year: year ?? null,
    badDate: year === undefined,
    compilation: g['secondary-types'].includes('Compilation'),
    credits: g['artist-credit'].map((c) => c.artist.id),
  };
}
export type GroupRow = ReturnType<typeof parseGroup>;
export async function analyzeGroups(
  file: string,
  limit: number,
  signal: AbortSignal,
) {
  const { sha256, metadata } = await snapshot(file, signal);
  const summary = {
    read: 0,
    invalid: 0,
    invalidDates: 0,
    compilations: 0,
    specialCredits: 0,
    multiple: 0,
    withYear: 0,
  };
  const types: Record<string, number> = {};
  for await (const line of lines(file, signal, 'release-group')) {
    const row = parseGroup(line);
    if (row.error) summary.invalid++;
    else {
      const key = row.kind ?? 'UNKNOWN';
      types[key] = (types[key] ?? 0) + 1;
      summary.invalidDates += Number(row.badDate);
      summary.withYear += Number(row.year !== null);
      summary.compilations += Number(row.compilation);
      summary.multiple += Number(row.credits.length > 1);
      summary.specialCredits += row.credits.filter((id) =>
        specialPurposeMbids.has(id),
      ).length;
    }
    if (++summary.read >= limit) break;
  }
  return { sha256, metadata, summary, types };
}
