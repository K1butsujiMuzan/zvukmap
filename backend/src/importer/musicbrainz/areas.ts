import { areaSchema } from '../../integrations/musicbrainz/dto.js';
import { identity, lines, nameKey } from './input.js';

export type AreaNode = {
  id: string;
  type: string;
  names: { name: string; locale?: string | null }[];
  countries: string[];
  subdivisions: string[];
  parents: string[];
  external: string[];
};

function externalKey(type: string | null | undefined, url: string) {
  if (type === 'geonames') {
    const id = /^https?:\/\/(?:sws|www)\.geonames\.org\/([1-9]\d*)\/?$/.exec(
      url,
    )?.[1];
    if (id) return 'geonames:' + id;
  }
  if (type === 'wikidata') {
    const id =
      /^https?:\/\/www\.wikidata\.org\/(?:wiki|entity)\/(Q[1-9]\d*)$/.exec(
        url,
      )?.[1];
    if (id) return 'wikidata:' + id;
  }
}
export function parseArea(raw: unknown): AreaNode {
  const a = areaSchema.parse(raw);
  const parents = new Set<string>(),
    external = new Set<string>();
  for (const r of a.relations ?? []) {
    if (r.ended !== false || r.end) continue;
    if (
      r.type === 'part of' &&
      r['target-type'] === 'area' &&
      r.direction === 'backward' &&
      r.area?.id
    )
      parents.add(r.area.id);
    if (
      r['target-type'] === 'url' &&
      r.direction === 'forward' &&
      r.url?.resource
    ) {
      const key = externalKey(r.type, r.url.resource);
      if (key) external.add(key);
    }
  }
  const names = [
    { name: a.name, locale: null },
    ...(a.aliases ?? []).map(({ name, locale }) => ({ name, locale })),
  ];
  if (
    names.some(
      ({ name, locale }) =>
        name.includes('\0') ||
        locale?.includes('\0') ||
        Buffer.byteLength(name) > 1024 ||
        Buffer.byteLength(nameKey(name)) > 1024,
    )
  )
    throw new Error('INVALID_AREA_TEXT');
  return {
    id: a.id,
    type: a.type ?? '',
    names,
    countries: a['iso-3166-1-codes'] ?? [],
    subdivisions: a['iso-3166-2-codes'] ?? [],
    parents: [...parents],
    external: [...external],
  };
}
export async function buildIndex(
  file: string,
  before: string,
  signal: AbortSignal,
) {
  const index = new Map<string, AreaNode>();
  for await (const line of lines(file, signal, 'area')) {
    let node: AreaNode;
    try {
      node = parseArea(JSON.parse(line ?? ''));
    } catch {
      throw new Error('INVALID_AREA_AT_LINE_' + (index.size + 1));
    }
    if (index.has(node.id)) throw new Error('DUPLICATE_AREA');
    index.set(node.id, node);
  }
  if (!index.size) throw new Error('EMPTY_AREA_INDEX');
  if ((await identity(file)) !== before) throw new Error('INPUT_CHANGED');
  return index;
}
