import { nameKey } from './input.js';
import { Matcher, type Place, type VerifiedArea } from './matcher.js';
import type { AreaNode } from './areas.js';
import { unique, type Reference } from '../geography/reference.js';

const letters = Object.fromEntries(
  Array.from('абвгдеёжзийклмнопрстуфхцчшщъыьэюяіўқғңөұүһә').map((l, i) => [
    l,
    'a b v g d e e zh z i y k l m n o p r s t u f kh ts ch sh shch _ y _ e yu ya i u k g n o u u h a'.split(
      ' ',
    )[i],
  ]),
);
export const searchKey = (s: string) =>
  Array.from(nameKey(s).normalize('NFD').replace(/\p{M}/gu, ''))
    .map((c) => letters[c] ?? c)
    .join('')
    .replace(/[^\p{L}\p{N}]/gu, '');
export function evidence(node: AreaNode, ref: Reference, parentGeo?: string) {
  const key = (name: string) =>
    searchKey(
      node.type === 'Subdivision'
        ? name.replace(/\s+(region|province|oblast)$/iu, '')
        : name,
    );
  const keys = new Set(ref.names.map(key).filter(Boolean));
  if (!node.names.some((n) => keys.has(key(n.name)))) return 'nameMissing';
  if (node.type === 'Subdivision' && !node.subdivisions.length)
    return 'missingISO';
  if (
    node.subdivisions.some((x) => x !== ref.iso) ||
    node.countries.some((x) => x !== ref.country)
  )
    return 'codeConflict';
  const ids = node.external
    .filter((s) => s.startsWith('geonames:'))
    .map((x) => x.slice(9));
  if (!ids.includes(ref.geo)) return 'missingID';
  if (
    ids.some(
      (id) =>
        id !== ref.geo &&
        !(id === parentGeo && node.subdivisions.includes(ref.iso)),
    )
  )
    return 'externalConflict';
  return 'ok';
}

export function audit(
  index: Map<string, AreaNode>,
  places: Place[],
  refs: Map<number, Reference>,
) {
  const baseline = new Matcher(index, places);
  const byGeo = unique(
    places.filter((p) => refs.has(p.id)),
    (p) => [refs.get(p.id)!.geo],
  );
  const reasons: Record<string, number> = {};
  const reject = (key: string) => {
    reasons[key] = (reasons[key] ?? 0) + 1;
  };
  const rows: (VerifiedArea & {
    names: string[];
    admin: string;
    basis: string;
  })[] = [];
  const baselineIds = new Map<string, Place>();
  const candidates = new Map<string, Place>();
  for (const node of index.values()) {
    const m = baseline.resolve(node.id);
    if (m.place && !m.reason && m.node?.id === node.id)
      baselineIds.set(node.id, m.place);
    if (node.type !== 'City' && node.type !== 'Subdivision') continue;
    const wanted = node.type === 'City' ? 'CITY' : 'REGION';
    const possible = node.external
      .filter((x) => x.startsWith('geonames:'))
      .map((x) => byGeo.get(x.slice(9)));
    const hits = possible.filter((p): p is Place => p?.kind === wanted);
    if (possible.includes(null) || hits.length > 1) {
      reject('ambiguousID');
      continue;
    }
    const p = hits[0];
    if (!p) {
      reject('missingReference');
      continue;
    }
    const ref = refs.get(p.id)!;
    const result = evidence(node, ref, refs.get(p.regionId ?? 0)?.geo);
    if (result !== 'ok') {
      reject(result);
      continue;
    }
    if (
      m.reason === 'CONFLICT' ||
      m.reason === 'CYCLE' ||
      m.reason === 'AMBIGUOUS' ||
      (m.place && ![p.id, p.countryId, p.regionId].includes(m.place.id))
    ) {
      reject(
        m.reason === 'CONFLICT' ||
          m.reason === 'CYCLE' ||
          m.reason === 'AMBIGUOUS'
          ? m.reason
          : 'baselineConflict',
      );
      continue;
    }
    candidates.set(node.id, p);
  }
  // Discard both ends of a many-to-one proposal. Never break ties by dump order.
  const single = unique([...candidates.keys()], (id) => [
    String(candidates.get(id)!.id),
  ]);
  const occupied = unique([...baselineIds.keys()], (id) => [
    String(baselineIds.get(id)!.id),
  ]);
  for (const [mbid, p] of candidates) {
    const key = String(p.id);
    if (!single.get(key) || (occupied.has(key) && occupied.get(key) !== mbid)) {
      reject('ambiguousTarget');
      continue;
    }
    const ref = refs.get(p.id)!;
    const node = index.get(mbid)!;
    // Require an explicit unbroken path. Intermediate districts cannot stand in for a state.
    let current: AreaNode | undefined = node;
    let valid = false;
    for (let depth = 0; current && depth < 64; depth++) {
      if (current.type === 'Country') {
        valid = baselineIds.get(current.id)?.id === p.countryId;
        break;
      }
      if (
        current.parents.length !== 1 ||
        current.countries.some((c) => c !== ref.country) ||
        current.subdivisions.some((x) => x !== ref.iso)
      )
        break;
      if (current !== node) {
        if (current.type === 'City') break;
        if (current.type === 'Subdivision') {
          if (
            !p.regionId ||
            candidates.get(current.id)?.id !== p.regionId ||
            single.get(String(p.regionId)) !== current.id ||
            (occupied.has(String(p.regionId)) &&
              occupied.get(String(p.regionId)) !== current.id)
          )
            break;
        }
      }
      current = index.get(current.parents[0]);
    }
    if (!valid) {
      reject('unverifiedHierarchy');
      continue;
    }
    rows.push({
      mbid,
      kind: p.kind,
      mapId: p.mapId,
      ...ref,
      basis: node.subdivisions.length ? 'GeoNames+ISO' : 'GeoNames+hierarchy',
    });
  }
  const enriched = new Matcher(index, places, [], [], rows);
  const groups: Record<string, Record<string, number>> = {};
  const count = (p: Place, label: string) => {
    const country = baseline.countryOf(p)?.isoAlpha2 ?? '';
    for (const key of [
      'world',
      ['RU', 'BY', 'KZ'].includes(country) ? country : 'other',
    ]) {
      const group = (groups[key] ??= {});
      const metric = label + '_' + p.kind;
      group[metric] = (group[metric] ?? 0) + 1;
    }
  };
  for (const p of baselineIds.values()) count(p, 'baseline');
  for (const row of rows) {
    const m = enriched.resolve(row.mbid);
    if (m.reason || m.place?.mapId !== row.mapId || m.node?.id !== row.mbid)
      throw Error('MATCHER_DIVERGENCE:' + row.mbid);
    count(m.place, 'verified');
    count(m.place, row.basis);
    if (!baselineIds.has(row.mbid)) count(m.place, 'new');
  }
  const targets = new Set<number>();
  for (const p of [
    ...baselineIds.values(),
    ...rows.map((row) => candidates.get(row.mbid)!),
  ]) {
    if (!targets.has(p.id)) count(p, 'territories');
    targets.add(p.id);
  }
  return { groups, reasons, rows };
}
