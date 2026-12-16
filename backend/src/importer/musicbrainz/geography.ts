import type { Tx } from '../session.js';
import type { classify } from './catalog.js';
import { sourceCode } from './catalog.js';
import { nameKey } from './input.js';
import type { Matcher, Match } from './matcher.js';
import type { Prisma } from '../../generated/prisma/client.js';

export const initialGeo = {
  withGeography: 0,
  withoutGeography: 0,
  mapped: 0,
  countries: 0,
  regions: 0,
  cities: 0,
  ambiguous: 0,
  missing: 0,
  conflicts: 0,
  cycles: 0,
};
type Item = Exclude<ReturnType<typeof classify>, string>;
export function facts({ a, kind }: Item, matcher: Matcher) {
  const output = [];
  for (const [field, ref, relation] of [
    ['area', a.area, 'ASSOCIATED_AREA'],
    [
      'begin-area',
      a.beginArea,
      kind === 'PERSON' ? 'BIRTH' : kind === 'GROUP' ? 'FORMATION' : null,
    ],
    [
      'end-area',
      a.endArea,
      kind === 'PERSON' ? 'DEATH' : kind === 'GROUP' ? 'DISSOLUTION' : null,
    ],
  ] as const) {
    const country = field === 'area' ? a.countryCode : null;
    const subdivisions = ref?.iso3166Subdivisions ?? [];
    const codes = new Set([
      ...(ref?.iso3166Alpha2 ?? []),
      ...subdivisions.map((value) => value.split('-')[0]),
    ]);
    if (country) codes.add(country);
    if (
      !codes.size &&
      !ref?.mbid &&
      !ref?.name &&
      !ref?.iso3166Subdivisions?.length &&
      !ref?.iso3166FormerCountries?.length
    )
      continue;
    const [code] = codes;
    const nation = matcher.country(code);
    let result: Match = ref?.mbid ? matcher.resolve(ref.mbid) : {};
    if (!relation) result = { reason: 'INCOMPLETE' };
    else if (
      codes.size > 1 ||
      [...codes].some((value) => !/^[A-Z]{2}$/.test(value)) ||
      subdivisions.some((value) => !/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(value)) ||
      (result.place &&
        code &&
        matcher.countryOf(result.place)?.isoAlpha2 !== code)
    )
      result = { reason: 'CONFLICT' };
    else if (!result.place && result.reason !== 'CONFLICT') {
      result = {
        place: nation,
        reason:
          result.reason ??
          (nation && !ref?.name && !subdivisions.length
            ? undefined
            : 'MISSING'),
      };
    }
    output.push({
      field,
      relation,
      result,
      origin: ref?.mbid ?? null,
      code: code ?? null,
      sourceCodes: [...codes],
      subdivisions,
    });
  }
  return output;
}
export class GeoBatch {
  private ids = new Map<string, Prisma.GeoExternalIdCreateManyInput>();
  private aliases: Prisma.GeoAliasCreateManyInput[] = [];
  private links = new Map<string, Prisma.ArtistGeoCreateManyInput>();
  readonly issues: Prisma.ImportIssueCreateManyInput[] = [];
  constructor(
    private matcher: Matcher,
    private observedAt: Date,
    private runId: number,
  ) {}
  proposals() {
    return this.links.values();
  }
  add(
    item: Item,
    artistId: number,
    line: number,
    stats: typeof initialGeo,
    direct?: ReadonlySet<string>,
  ) {
    const observedAt = this.observedAt;
    const rows = facts(item, this.matcher);
    stats[rows.length ? 'withGeography' : 'withoutGeography']++;
    const levels = new Set<string>();
    for (const {
      field,
      relation,
      result,
      origin,
      code,
      sourceCodes,
      subdivisions,
    } of rows) {
      const { place, reason, node, method } = result;
      if (
        direct &&
        (!origin ||
          !direct.has(origin) ||
          reason ||
          node?.id !== origin ||
          !place ||
          !relation)
      ) {
        if (reason === 'AMBIGUOUS') stats.ambiguous++;
        else if (reason === 'CONFLICT' || reason === 'CYCLE') stats.conflicts++;
        else stats.missing++;
        continue;
      }
      const details = {
        field,
        origin,
        code,
        sourceCodes,
        subdivisions,
        rule:
          method ??
          (node ? 'MBID' : origin && place && !reason ? 'MBID' : 'COUNTRY'),
        matched: node?.id ?? null,
        reason: reason ?? null,
      };
      if (reason) {
        stats[
          reason === 'AMBIGUOUS'
            ? 'ambiguous'
            : reason === 'CONFLICT'
              ? 'conflicts'
              : reason === 'CYCLE'
                ? 'cycles'
                : 'missing'
        ]++;
        const now = new Date();
        this.issues.push({
          runId: this.runId,
          scopeOrdinal: 1,
          itemKey: String(line),
          stage: field,
          code: 'GEO_' + reason,
          details: { ...details, mbid: item.a.mbid, areaId: place?.id ?? null },
          firstSeenAt: now,
          lastSeenAt: now,
        });
      }
      if (!place || !relation) continue;
      levels.add(place.kind);
      const linkKey = artistId + ':' + field;
      const previous = this.links.get(linkKey);
      if (
        previous &&
        (previous.areaId !== place.id || previous.kind !== relation)
      ) {
        stats.conflicts++;
        const now = new Date();
        this.issues.push({
          runId: this.runId,
          scopeOrdinal: 1,
          itemKey: String(line),
          stage: field,
          code: 'GEO_DUPLICATE_CONFLICT',
          details: {
            ...details,
            previous: previous.areaId,
            candidate: place.id,
          },
          firstSeenAt: now,
          lastSeenAt: now,
        });
        continue;
      }
      if (!previous)
        this.links.set(linkKey, {
          artistId,
          areaId: place.id,
          sourceCode,
          kind: relation,
          evidenceKey: field,
          evidenceRef: JSON.stringify(details),
          observedAt,
        });
      if (!direct && node && method && !this.ids.has(node.id)) {
        this.ids.set(node.id, {
          sourceCode,
          namespace: 'area_mbid',
          externalId: node.id,
          areaId: place.id,
          method,
          evidenceRef: 'mb-artist-3/' + method + '/area/' + node.id,
          confirmedAt: new Date(),
          observedAt,
        });
        for (const { name, locale } of node.names)
          this.aliases.push({
            areaId: place.id,
            sourceCode,
            alias: name,
            nameKey: nameKey(name),
            locale,
            observedAt,
          });
      }
    }
    if (levels.size) stats.mapped++;
    if (levels.has('COUNTRY')) stats.countries++;
    if (levels.has('REGION')) stats.regions++;
    if (levels.has('CITY')) stats.cities++;
  }
  async save(tx: Tx) {
    if (this.ids.size)
      await tx.geoExternalId.createMany({
        data: [...this.ids.values()],
        skipDuplicates: true,
      });
    if (this.aliases.length)
      await tx.geoAlias.createMany({
        data: this.aliases,
        skipDuplicates: true,
      });
    if (!this.links.size) return;
    const existing = await tx.artistGeo.findMany({
      where: {
        sourceCode,
        artistId: { in: [...this.links.values()].map((l) => l.artistId) },
      },
      include: {
        area: { select: { kind: true, countryId: true, regionId: true } },
      },
    });
    for (const prev of existing) {
      const key = prev.artistId + ':' + prev.evidenceKey;
      const link = this.links.get(key);
      if (!link) continue;
      this.links.delete(key);
      if (prev.areaId === link.areaId || prev.observedAt > this.observedAt)
        continue;
      const p = this.matcher.place(link.areaId);
      if (
        p &&
        (p.countryId === prev.areaId || p.regionId === prev.areaId) &&
        prev.kind === link.kind
      ) {
        await tx.artistGeo.update({
          where: {
            artistId_sourceCode_evidenceKey: {
              artistId: prev.artistId,
              sourceCode,
              evidenceKey: prev.evidenceKey,
            },
          },
          data: link,
        });
      } else if (
        prev.area.countryId !== link.areaId &&
        prev.area.regionId !== link.areaId
      ) {
        const now = new Date();
        this.issues.push({
          runId: this.runId,
          scopeOrdinal: 1,
          itemKey: 'artist:' + prev.artistId,
          stage: prev.evidenceKey,
          code: 'GEO_EXISTING_CONFLICT',
          details: { previous: prev.areaId, candidate: link.areaId },
          firstSeenAt: now,
          lastSeenAt: now,
        });
      }
    }
    if (this.links.size)
      await tx.artistGeo.createMany({ data: [...this.links.values()] });
  }
}
