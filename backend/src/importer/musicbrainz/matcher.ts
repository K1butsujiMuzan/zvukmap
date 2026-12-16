import type { Tx } from '../session.js';
import type { AreaNode } from './areas.js';
import { nameKey } from './input.js';
import { sourceCode } from './catalog.js';

export type Place = {
  id: number;
  kind: string;
  mapId: string;
  name: string;
  countryId: number | null;
  regionId: number | null;
  isoAlpha2: string | null;
  iso3166_2: string | null;
};
export type Match = {
  place?: Place;
  reason?: 'AMBIGUOUS' | 'MISSING' | 'CYCLE' | 'CONFLICT' | 'INCOMPLETE';
  node?: AreaNode;
  method?: 'EXACT_CODE' | 'EXPLICIT_LINK' | 'RULE' | 'REVIEWED';
};
const key = (name: string) =>
  nameKey(name)
    .replaceAll('ё', 'е')
    .replace(/[‐‑–—]/gu, '-');
// Reviewed City records carry a subdivision code too. The MBID belongs to the city.
const cities = new Map([
  [
    '47323b71-af21-42f7-ae02-380b31ee1b94',
    ['BY-HM', '1159151149', 'BLR-4825', 'Минск'],
  ],
  [
    'f310740c-ad62-48c0-839b-e86581b9f464',
    ['RU-MOW', '1159151585', 'RU-MOW', 'Москва'],
  ],
  [
    '808e1ef8-5390-4300-a615-c4df977cc349',
    ['RU-SPE', '1159151291', 'RU-SPE', 'Санкт-Петербург'],
  ],
]);
// Explicit bilingual correspondences, scoped to a verified country and subdivision.
const regionsByCode = new Map([
  ['US-CA', ['California', 'Калифорния']],
  ['US-NY', ['New York', 'Нью-Йорк']],
  ['US-MI', ['Michigan', 'Мичиган']],
  ['US-TN', ['Tennessee', 'Теннесси']],
  ['US-UT', ['Utah', 'Юта']],
  ['SE-AB', ['Stockholms län', 'Стокгольм']],
  ['ES-MD', ['Comunidad de Madrid', 'Мадрид']],
]);
const cityNames = new Map([
  ['US/Калифорния/Los Angeles', 'Лос-Анджелес'],
  ['US/Юта/Salt Lake City', 'Солт-Лейк-Сити'],
  ['US/Теннесси/Memphis', 'Мемфис'],
  ['SE/Стокгольм/Stockholm', 'Стокгольм'],
  ['ES/Мадрид/Madrid', 'Мадрид'],
  ['DE/DE-BE/Berlin', 'Берлин'],
]);
export type VerifiedArea = {
  mbid: string;
  kind: string;
  mapId: string;
  country: string;
  regionMapId: string | null;
  geo: string;
  iso: string;
};
export async function loadMatcher(
  tx: Tx,
  index: Map<string, AreaNode>,
  verified: VerifiedArea[] = [],
) {
  const places = await tx.geoArea.findMany({
    select: {
      id: true,
      kind: true,
      mapId: true,
      name: true,
      countryId: true,
      regionId: true,
      isoAlpha2: true,
      iso3166_2: true,
    },
  });
  const aliases = await tx.geoAlias.findMany({
    where: { sourceCode: { not: sourceCode } },
    select: { alias: true, areaId: true },
  });
  const ids = await tx.geoExternalId.findMany({
    select: {
      sourceCode: true,
      namespace: true,
      externalId: true,
      areaId: true,
    },
  });
  return new Matcher(index, places, aliases, ids, verified);
}
export class Matcher {
  private byId = new Map<number, Place>();
  private names = new Map<string, Set<Place>>();
  private iso = new Map<string, Place>();
  private ids = new Map<string, Place>();
  private cache = new Map<string, Match>();
  private verified = new Map<string, Place>();
  private original?: Matcher;
  constructor(
    private index: Map<string, AreaNode>,
    places: Place[],
    aliases: { alias: string; areaId: number }[] = [],
    ids: {
      sourceCode: string;
      namespace: string;
      externalId: string;
      areaId: number;
    }[] = [],
    verified: VerifiedArea[] = [],
  ) {
    for (const p of places) {
      this.byId.set(p.id, p);
      this.addName(p.name, p);
      if (p.isoAlpha2) this.iso.set(p.isoAlpha2, p);
      if (p.iso3166_2) this.iso.set(p.iso3166_2, p);
    }
    for (const a of aliases) this.addName(a.alias, this.byId.get(a.areaId)!);
    for (const x of ids) {
      if (x.sourceCode === sourceCode && x.namespace === 'area_mbid')
        this.ids.set(x.externalId, this.byId.get(x.areaId)!);
      if (
        (x.sourceCode === 'geonames' && x.namespace === 'geonames_id') ||
        (x.sourceCode === 'wikidata' && x.namespace === 'wikidata_id')
      )
        this.ids.set(
          x.sourceCode + ':' + x.externalId,
          this.byId.get(x.areaId)!,
        );
    }
    if (verified.length) {
      // A verified parent must not enable an unreviewed name-only child match.
      this.original = new Matcher(index, places, aliases, ids);
      const byMap = new Map(places.map((p) => [p.kind + '/' + p.mapId, p]));
      for (const row of verified) {
        const p = byMap.get(row.kind + '/' + row.mapId);
        const region = p?.regionId ? this.byId.get(p.regionId) : undefined;
        const admin = region ?? p;
        const known = this.ids.get(row.mbid);
        const external = this.ids.get('geonames:' + row.geo);
        const node = index.get(row.mbid);
        const previous = this.original.resolve(row.mbid);
        if (
          !p ||
          !node ||
          previous.reason === 'CONFLICT' ||
          previous.reason === 'AMBIGUOUS' ||
          previous.reason === 'CYCLE' ||
          (previous.place &&
            ![p.id, p.regionId, p.countryId].includes(previous.place.id)) ||
          node.subdivisions.some((code) => code !== row.iso) ||
          !node.external.includes('geonames:' + row.geo) ||
          (node.type === 'City'
            ? 'CITY'
            : node.type === 'Subdivision'
              ? 'REGION'
              : '') !== row.kind ||
          this.countryOf(p)?.isoAlpha2 !== row.country ||
          (region?.mapId ?? null) !== row.regionMapId ||
          (admin?.iso3166_2 && admin.iso3166_2 !== row.iso) ||
          (this.iso.has(row.iso) && this.iso.get(row.iso) !== admin) ||
          (known && known !== p) ||
          (external && external !== p) ||
          this.verified.has(row.mbid)
        )
          throw Error('REFERENCE_CONFLICT:' + row.mbid);
        this.verified.set(row.mbid, p);
      }
    }
  }
  private addName(name: string, p: Place) {
    const k = key(name);
    const set = this.names.get(k) ?? new Set<Place>();
    set.add(p);
    this.names.set(k, set);
  }
  place(id: number) {
    return this.byId.get(id);
  }
  country(code?: string | null) {
    return code && /^[A-Z]{2}$/.test(code) ? this.iso.get(code) : undefined;
  }
  countryOf(p: Place) {
    return p.countryId === null ? p : this.byId.get(p.countryId);
  }
  resolve(id: string, path = new Set<string>()): Match {
    if (this.original && !this.verified.has(id))
      return this.original.resolve(id, path);
    const cached = this.cache.get(id);
    if (cached) return cached;
    if (path.has(id) || path.size >= 64) return { reason: 'CYCLE' };
    const node = this.index.get(id);
    const known = this.ids.get(id);
    if (!node) return known ? { place: known } : { reason: 'MISSING' };
    path.add(id);
    const parents = node.parents.map((p) => this.resolve(p, path));
    path.delete(id);
    const result = this.match(node, known, parents);
    if (result.reason !== 'CYCLE') this.cache.set(id, result);
    return result;
  }
  private match(
    node: AreaNode,
    known: Place | undefined,
    parents: Match[],
  ): Match {
    const conflict: Match = { reason: 'CONFLICT' };
    const kind = (
      { Country: 'COUNTRY', Subdivision: 'REGION', City: 'CITY' } as Record<
        string,
        string
      >
    )[node.type];
    const codes = [
      ...new Set(
        node.countries.concat(node.subdivisions.map((s) => s.split('-')[0])),
      ),
    ];
    if (
      codes.length > 1 ||
      codes.some((value) => !/^[A-Z]{2}$/.test(value)) ||
      node.subdivisions.some((x) => !/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(x))
    )
      return conflict;
    const country = this.country(codes[0]);
    const subdivisions = new Set(
      node.subdivisions.map((code) => this.iso.get(code)).filter((x) => !!x),
    );
    if (subdivisions.size > 1) return conflict;
    const [region] = subdivisions;
    const iso =
      kind === 'COUNTRY' ? country : kind === 'REGION' ? region : undefined;
    const external = node.external
      .map((x) => this.ids.get(x))
      .filter((x) => !!x);
    const verified = this.verified.get(node.id);
    const direct = known ?? iso ?? external[0] ?? verified;
    if (
      direct &&
      ((kind && direct.kind !== kind) ||
        (verified && direct !== verified) ||
        (iso && iso !== direct) ||
        external.some((x) => x !== direct))
    )
      return conflict;
    if (parents.some((p) => p.reason === 'CYCLE')) return { reason: 'CYCLE' };
    if (parents.some((p) => p.reason === 'CONFLICT')) return conflict;
    const ancestors = parents.flatMap((p) => (p.place ? [p.place] : []));
    const countries = new Set(
      [...ancestors, direct, region, country].flatMap((p) =>
        p ? [this.countryOf(p)] : [],
      ),
    );
    const regions = new Set(
      [...ancestors, direct, region].flatMap((p) =>
        p?.kind === 'REGION'
          ? [p]
          : p?.regionId
            ? [this.byId.get(p.regionId)]
            : [],
      ),
    );
    const [c] = countries,
      [r] = regions;
    if (countries.size > 1 || (codes.length && c && c.isoAlpha2 !== codes[0]))
      return conflict;
    const fallback = (reason: Match['reason']): Match => {
      const place = regions.size === 1 ? r : c;
      const parent = parents.find((p) => p.place === place);
      return { ...parent, place, reason };
    };
    if (regions.size > 1) return fallback('AMBIGUOUS');
    if (direct)
      return {
        place: direct,
        node,
        method: known ? undefined : iso ? 'EXACT_CODE' : 'EXPLICIT_LINK',
      };
    if (!c || !kind || kind === 'COUNTRY') return fallback('MISSING');
    if (parents.some((p) => !p.place || p.reason === 'AMBIGUOUS'))
      return fallback('INCOMPLETE');
    const reviewed = cities.get(node.id);
    if (reviewed) {
      const [code, mapId, parent, name] = reviewed;
      const city = [...(this.names.get(key(name)) ?? [])].find(
        (p) => p.kind === 'CITY' && p.mapId === mapId,
      );
      if (
        node.type !== 'City' ||
        code !== node.subdivisions[0] ||
        !city ||
        city.countryId !== c.id ||
        !city.regionId ||
        this.byId.get(city.regionId)?.mapId !== parent ||
        (r && city.regionId !== r.id)
      )
        return conflict;
      return { place: city, node, method: 'REVIEWED' };
    }
    if (
      kind === 'CITY' &&
      !r &&
      node.parents.some((id) => this.index.get(id)?.type === 'Subdivision')
    )
      return fallback('INCOMPLETE');
    if (kind === 'REGION' && r) return fallback('INCOMPLETE');
    const candidates = new Set<Place>();
    const names = node.names.map((n) => n.name);
    if (kind === 'REGION') {
      for (const code of node.subdivisions) {
        const pair = regionsByCode.get(code);
        if (pair && names.includes(pair[0])) names.push(pair[1]);
      }
    } else {
      const translated = cityNames.get(
        [c.isoAlpha2, r?.name ?? node.subdivisions[0], names[0]].join('/'),
      );
      if (translated) names.push(translated);
    }
    for (const name of names) {
      for (const p of this.names.get(key(name)) ?? []) {
        if (
          p.kind !== kind ||
          p.countryId !== c.id ||
          (r && p.regionId !== r.id)
        )
          continue;
        if (
          p.iso3166_2 &&
          node.subdivisions.length &&
          !node.subdivisions.includes(p.iso3166_2)
        )
          return conflict;
        candidates.add(p);
      }
    }
    if (candidates.size !== 1)
      return fallback(candidates.size ? 'AMBIGUOUS' : 'MISSING');
    const [place] = candidates;
    return { place, node, method: 'RULE' };
  }
}
