import type { Tx } from '../session.js';
import type { MusicBrainzArtist } from '../../integrations/musicbrainz/normalize.js';
import { nameKey } from './input.js';
import { missingLifeYears, personLifeYears } from './life-dates.js';

export const sourceCode = 'musicbrainz';

// https://musicbrainz.org/doc/Style/Unknown_and_untitled/Special_purpose_artist
export const specialPurposeMbids = new Set([
  'f731ccc4-e22a-43af-a747-64213329e088', // [anonymous]
  '33cf029c-63b0-41a0-9855-be2a3665fb3b', // [data]
  '314e1c25-dde7-4e4d-b2f4-0a7b9f7c56dc', // [dialogue]
  'eec63d3c-3b81-4ad4-b1e4-7c147d4d2b61', // [no artist]
  '9be7f096-97ec-4615-8957-8d40b5dcbc41', // [traditional]
  '125ec42a-7229-4250-afc5-e057484327fe', // [unknown]
  '89ad4ac3-39f7-470e-963a-56509c546377', // Various Artists
  '7e84f845-ac16-41fe-9ff8-df12eb32af55', // MusicBrainz Test Artist
]);
const nonMusicalDescriptions = new Set([
  'non-musical artist',
  'non-musical person',
  'non-musical group',
]);
const musicalRelationships = new Set([
  'member of band',
  'instrumental supporting musician',
  'vocal supporting musician',
  'conductor position',
]);

function year(value?: string | null) {
  const n =
    value && /^\d{4}(?:-\d\d(?:-\d\d)?)?$/.test(value)
      ? Number(value.slice(0, 4))
      : 0;
  return n || undefined;
}
export function countryFilter(
  a: {
    area?: { iso3166Alpha2?: string[] | null } | null;
    countryCode?: string | null;
  },
  countries: string[],
) {
  const codes = a.area?.iso3166Alpha2 ?? [];
  if (
    countries.length &&
    (codes.length > 1 ||
      (a.countryCode && codes.length && !codes.includes(a.countryCode)))
  )
    return 'COUNTRY_CONFLICT';
  if (countries.length && !countries.includes(a.countryCode ?? codes[0] ?? ''))
    return 'filtered';
  return null;
}
export function classify(a: MusicBrainzArtist, countries: string[]) {
  const excluded = countryFilter(a, countries);
  if (excluded) return excluded;
  if (specialPurposeMbids.has(a.mbid)) return 'SPECIAL_PURPOSE_ARTIST';
  if (a.type === 'Character') return 'CHARACTER';
  if (a.disambiguation && nonMusicalDescriptions.has(nameKey(a.disambiguation)))
    return 'NON_MUSICAL_ARTIST';
  const kind =
    a.type === 'Person'
      ? 'PERSON'
      : ['Group', 'Choir', 'Orchestra'].includes(a.type ?? '')
        ? 'GROUP'
        : null;
  if (a.type && a.type !== 'Other' && !kind) return 'UNSUPPORTED_TYPE';
  const role = a.relationships?.some(
    (r) =>
      r.targetType === 'artist' &&
      r.artist?.mbid &&
      musicalRelationships.has(r.type ?? '') &&
      (r.direction === 'forward' || r.direction === 'backward'),
  );
  if (!kind && !role) return 'UNCONFIRMED_ROLE';
  const from = kind === 'GROUP' ? year(a.lifeSpan?.begin) : undefined;
  const to = kind === 'GROUP' ? year(a.lifeSpan?.end) : undefined;
  if (from && to && from > to) return 'INVALID_PERIOD';
  return { a, kind, from, to };
}

export async function saveArtist(
  tx: Tx,
  item: Exclude<ReturnType<typeof classify>, string>,
  observedAt: Date,
  writeLifeDates = true,
) {
  const { a, kind, from, to } = item;
  const key = { sourceCode, namespace: 'artist_mbid', externalId: a.mbid };
  const where = { sourceCode_namespace_externalId: key };
  const link = await tx.artistExternalId.findUnique({
    where,
    include: { artist: true },
  });
  const old = link?.artist;
  if (
    old &&
    (old.sourceCode !== sourceCode || (old.kind && kind && old.kind !== kind))
  )
    return 'IDENTITY_CONFLICT';
  if (old && (old.observedAt >= observedAt || link.observedAt > observedAt))
    return {
      outcome: 'repeated',
      artistId: old.id,
      current: old.observedAt <= observedAt && link.observedAt <= observedAt,
    } as const;
  const activeFromYear = from ?? old?.activeFromYear;
  const activeToYear = to ?? old?.activeToYear;
  if (activeFromYear && activeToYear && activeFromYear > activeToYear)
    return 'INVALID_PERIOD';
  const life =
    writeLifeDates && kind === 'PERSON'
      ? personLifeYears(a.lifeSpan, observedAt.getUTCFullYear())
      : null;
  const lifeYears =
    life &&
    missingLifeYears(
      {
        birthYear: old?.birthYear ?? null,
        deathYear: old?.deathYear ?? null,
        activeFromYear: activeFromYear ?? null,
        activeToYear: activeToYear ?? null,
      },
      life,
    );
  const data = {
    sourceCode,
    observedAt,
    name: a.name,
    nameKey: nameKey(a.name),
    kind: kind ?? old?.kind,
    disambiguation: a.disambiguation ?? old?.disambiguation,
    activeFromYear,
    activeToYear,
    birthYear:
      old?.birthYear == null ? (lifeYears?.birthYear ?? undefined) : undefined,
    deathYear:
      old?.deathYear == null ? (lifeYears?.deathYear ?? undefined) : undefined,
  };
  const artist = old
    ? await tx.artist.update({ where: { id: old.id }, data })
    : await tx.artist.create({ data });
  const artistId = artist.id;
  if (link) await tx.artistExternalId.update({ where, data: { observedAt } });
  else
    await tx.artistExternalId.create({
      data: {
        ...key,
        artistId,
        method: 'NATIVE_ID',
        observedAt,
        confirmedAt: new Date(),
        evidenceRef: 'https://musicbrainz.org/artist/' + a.mbid,
      },
    });
  const aliases = new Map<string, string | null>();
  for (const alias of a.aliases ?? [])
    aliases.set(alias.name, aliases.get(alias.name) ?? alias.locale);
  if (aliases.size) {
    const existing = old
      ? await tx.artistAlias.findMany({ where: { artistId, sourceCode } })
      : [];
    const known = new Map(existing.map((row) => [row.alias, row]));
    const added = [];
    for (const [alias, locale] of aliases) {
      const prev = known.get(alias);
      const identity = { artistId, sourceCode, alias };
      if (!prev)
        added.push({
          ...identity,
          nameKey: nameKey(alias),
          locale,
          observedAt,
        });
      else if (prev.observedAt < observedAt)
        await tx.artistAlias.update({
          where: { artistId_sourceCode_alias: identity },
          data: { observedAt, locale: prev.locale ?? locale },
        });
    }
    if (added.length) await tx.artistAlias.createMany({ data: added });
  }
  return {
    outcome: old ? 'updated' : 'inserted',
    artistId,
    current: true,
  } as const;
}
