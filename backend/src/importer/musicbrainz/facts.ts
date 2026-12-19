import { z } from 'zod';
import { countryFilter } from './catalog.js';

const iso = z.string().regex(/^[A-Z]{2}$/);
const artist = z.object({
  id: z.uuid(),
  country: iso.nullish(),
  area: z.object({ 'iso-3166-1-codes': iso.array().nullish() }).nullish(),
  genres: z.unknown().optional(),
  relations: z.array(z.unknown()).nullish(),
});
const genre = z.object({
  id: z.uuid(),
  name: z.string(),
  count: z.int().positive(),
});
const relation = z.object({
  type: z.string(),
  'target-type': z.string(),
  ended: z.unknown().optional(),
});
const membership = z.object({
  direction: z.enum(['forward', 'backward']),
  artist: z.object({ id: z.uuid() }),
});
const link = z.object({
  ended: z.literal(false),
  end: z.null().optional(),
  direction: z.literal('forward'),
  url: z.object({ resource: z.string() }),
});
const kinds = new Map([
  ['official homepage', 'OFFICIAL_SITE'],
  ['social network', 'SOCIAL'],
  ['myspace', 'SOCIAL'],
  ...[
    'streaming',
    'free streaming',
    'purchase for download',
    'soundcloud',
    'bandcamp',
    'youtube music',
    'youtube',
    'last.fm',
  ].map((type): [string, string] => [type, 'MUSIC_LINK']),
]);
function https(s: string) {
  if (!/^https:\/\/[^/?#]/i.test(s) || /[\s\\\p{Cc}]/u.test(s)) return null;
  const u = URL.parse(s);
  return u &&
    u.hostname.includes('.') &&
    !u.username &&
    !u.password &&
    Buffer.byteLength(u.href) <= 2048
    ? u.href
    : null;
}

export function facts(
  line: string | null,
  countries: string[],
  dictionary: ReadonlyMap<string, string> | null,
) {
  if (line === null) return 'INVALID_ENCODING_OR_SIZE';
  let value: unknown;
  try {
    value = JSON.parse(line);
  } catch {
    return 'INVALID_JSON';
  }
  const parsed = artist.safeParse(value);
  if (!parsed.success) return 'INVALID_ARTIST';
  const a = parsed.data;
  const excluded = countryFilter(
    {
      countryCode: a.country,
      area: { iso3166Alpha2: a.area?.['iso-3166-1-codes'] },
    },
    countries,
  );
  if (excluded) return excluded;
  const issues = new Set<string>();
  const genres = new Map<string, string>();
  const links: { uri: string; kind: string }[] = [];
  const members: { other: string; forward: boolean }[] = [];
  if (dictionary && a.genres != null) {
    if (!Array.isArray(a.genres)) issues.add('INVALID_GENRES');
    else
      for (const item of a.genres) {
        const g = genre.safeParse(item);
        if (g.success && dictionary.get(g.data.id) === g.data.name)
          genres.set('genre:' + g.data.id, g.data.name);
        else issues.add('UNCONFIRMED_GENRE');
      }
  }
  for (const item of a.relations ?? []) {
    const r = relation.safeParse(item);
    if (!r.success) {
      issues.add('INVALID_RELATION');
      continue;
    }
    const target = r.data['target-type'];
    if (target === 'artist' && r.data.type === 'member of band') {
      const m = membership.safeParse(item);
      if (m.success && m.data.artist.id !== a.id)
        members.push({
          other: m.data.artist.id,
          forward: m.data.direction === 'forward',
        });
      else issues.add('INVALID_MEMBER');
    }
    const kind = kinds.get(r.data.type);
    if (target !== 'url' || !kind || r.data.ended === true) continue;
    const l = link.safeParse(item);
    const uri = l.success ? https(l.data.url.resource) : null;
    if (uri) links.push({ kind, uri });
    else issues.add('INVALID_LINK');
  }
  return { id: a.id, genres, links, members, issues };
}
export type Row = ReturnType<typeof facts>;
