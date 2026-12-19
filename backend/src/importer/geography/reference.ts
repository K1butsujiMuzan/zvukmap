import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { areaKinds, readAreaFile } from './files.js';
import { isoCountries } from './iso.js';
import { nameKey } from '../../common/name-key.js';
import type { Place } from '../musicbrainz/matcher.js';

const files = {
  'ne_10m_populated_places.dbf':
    'eff834a8727e06f28fc52b04393c462d074aecf9a7acd1b870e766240a995b6c',
  'r.dbf': '7b3244333680d6aec58cc49bde9484177a0baa44c974ec9d371a8f7f1cdb5359',
  'admin1CodesASCII.txt':
    '2e4867f5397acb056ea26377601b57af37cb4c81399770225018e9e439e91ad3',
  'cities5000.txt':
    'a6bc8e0f5cf156be2f567a1210b5ed0fe5289eb30cd90e294343ca3bf85a9ba7',
};
export const digest = (data: Buffer | string) =>
  createHash('sha256').update(data).digest('hex');
async function pinned(dir: string, file: keyof typeof files) {
  const bytes = await readFile(join(dir, file));
  if (digest(bytes) !== files[file]) throw Error('REFERENCE_HASH: ' + file);
  return bytes;
}

// Only the pinned UTF-8 dBASE tables above are supported.
function attributes(data: Buffer) {
  const columns = new Map<string, [number, number]>();
  let offset = 1;
  for (let i = 32; data[i] !== 13; i += 32) {
    const name = data
      .toString('ascii', i, i + 11)
      .split('\0')[0]
      .toLowerCase();
    const length = data[i + 16];
    columns.set(name, [offset, offset + length]);
    offset += length;
  }
  if (offset !== data.readUInt16LE(10)) throw Error('DBF_WIDTH');
  const rows: Record<string, string>[] = [];
  for (let n = 0; n < data.readUInt32LE(4); n++) {
    const pos = data.readUInt16LE(8) + n * offset;
    if (data[pos] !== 32) continue;
    const row: Record<string, string> = {};
    for (const key of [
      'ne_id',
      'adm1_code',
      'iso_3166_2',
      'iso_a2',
      'name_ru',
      'name',
      'name_en',
      'nameascii',
      'gn_id',
      'geonamesid',
      'latitude',
      'longitude',
    ]) {
      const col = columns.get(key);
      if (col)
        row[key] = data
          .toString('utf8', pos + col[0], pos + col[1])
          .split('\0')[0]
          .trim();
    }
    rows.push(row);
  }
  return rows;
}
export function nearby(
  lat: number,
  lon: number,
  y: number,
  x: number,
  km: number,
) {
  if (
    ![lat, lon, y, x].every(Number.isFinite) ||
    Math.max(Math.abs(lat), Math.abs(y)) > 90 ||
    Math.max(Math.abs(lon), Math.abs(x)) > 180
  )
    return false;
  const rad = Math.PI / 180;
  const h =
    Math.sin(((y - lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) *
      Math.cos(y * rad) *
      Math.sin(((x - lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h)) <= km;
}
export type Reference = {
  geo: string;
  iso: string;
  names: string[];
  admin: string;
  country: string;
  regionMapId: string | null;
};
export function unique<T>(items: T[], keys: (item: T) => string[]) {
  const out = new Map<string, T | null>();
  for (const item of items)
    for (const k of new Set(keys(item)))
      if (k) out.set(k, out.has(k) ? null : item);
  return out;
}
export async function references(dir: string) {
  const cities = unique(
    attributes(await pinned(dir, 'ne_10m_populated_places.dbf')),
    (r) => [r.ne_id],
  );
  const regions = unique(attributes(await pinned(dir, 'r.dbf')), (r) => [
    r.adm1_code,
    r.iso_3166_2,
  ]);
  const table = async (file: 'cities5000.txt' | 'admin1CodesASCII.txt') =>
    (await pinned(dir, file))
      .toString()
      .trimEnd()
      .split(/\r?\n/)
      .map((line) => line.split('\t'));
  const admin = unique(await table('admin1CodesASCII.txt'), (r) => [r[3]]);
  const towns = unique(await table('cities5000.txt'), (r) => [r[0]]);
  const places: Place[] = [],
    refs = new Map<number, Reference>();
  const byMap = new Map<string, Place>();
  const stats: Record<string, number> = {};
  const count = (key: string) => {
    stats[key] = (stats[key] ?? 0) + 1;
  };
  const mapHashes: Record<string, string> = {};
  for (const kind of areaKinds) {
    const { rows, issues } = await readAreaFile('data/geography', kind);
    mapHashes[kind] = digest(JSON.stringify({ rows, issues }));
    stats[kind + '_invalid'] = issues.length;
    for (const { mapId, fields: f, countryCode, regionId } of rows) {
      const parent = byMap.get(
        'COUNTRY/' + (countryCode === 'SSD' ? 'SDS' : countryCode),
      );
      const region = byMap.get('REGION/' + regionId);
      if (
        kind !== 'COUNTRY' &&
        (!parent || (regionId && region?.countryId !== parent.id))
      ) {
        count('missingParent');
        continue;
      }
      const p: Place = {
        id: places.length + 1,
        kind,
        mapId,
        name: f.name,
        countryId: parent?.id ?? null,
        regionId: region?.id ?? null,
        isoAlpha2:
          kind === 'COUNTRY'
            ? (isoCountries.get(mapId)?.isoAlpha2 ?? null)
            : null,
        iso3166_2: null,
      };
      places.push(p);
      byMap.set(kind + '/' + mapId, p);
      if (kind === 'COUNTRY') continue;
      const city = kind === 'CITY';
      const ne = (city ? cities : regions).get(mapId);
      if (!ne) {
        count(kind + '_missingOrAmbiguousID');
        continue;
      }
      count(kind + '_naturalEarth');
      const country = parent?.isoAlpha2;
      if (!country || ne.iso_a2 !== country || ne.name_ru !== f.name) {
        count(kind + '_nameOrCountryConflict');
        continue;
      }
      const geo = city ? ne.geonamesid : ne.gn_id;
      const gn = (city ? towns : admin).get(geo);
      if (!gn) {
        count(kind + '_missingGeoNames');
        continue;
      }
      const names = [
        ne.name,
        ne.name_en,
        ne.nameascii,
        gn[1],
        gn[2],
        f.name,
      ].filter(Boolean);
      if (!city) {
        const iso = ne.iso_3166_2;
        if (
          !gn[0].startsWith(country + '.') ||
          !iso.startsWith(country + '-') ||
          !/^..-[A-Z0-9]{1,3}$/.test(iso) ||
          regions.get(iso) !== ne
        ) {
          count('regionCodeConflict');
          continue;
        }
        refs.set(p.id, {
          geo,
          iso,
          names: [...new Set(names)],
          admin: gn[0],
          country,
          regionMapId: null,
        });
      } else {
        const localNames = new Set(
          [ne.name, ne.name_en, ne.nameascii, f.name]
            .filter(Boolean)
            .map(nameKey),
        );
        if (
          ![gn[1], gn[2], ...gn[3].split(',')].some((s) =>
            localNames.has(nameKey(s)),
          )
        ) {
          count('cityNameConflict');
          continue;
        }
        const r = refs.get(region?.id ?? 0);
        if (
          !r ||
          gn[6] !== 'P' ||
          !/^PPL(?:A[1-5]?|C)?$/.test(gn[7]) ||
          gn[8] !== country ||
          r.admin !== country + '.' + gn[10]
        ) {
          count('cityHierarchyOrType');
          continue;
        }
        const lat = f.latitude ?? NaN,
          lon = f.longitude ?? NaN;
        if (
          !nearby(lat, lon, +ne.latitude, +ne.longitude, 10) ||
          !nearby(lat, lon, +gn[4], +gn[5], 15)
        ) {
          count('coordinateConflict');
          continue;
        }
        refs.set(p.id, {
          geo,
          iso: r.iso,
          names: [...new Set(names)],
          admin: r.admin,
          country,
          regionMapId: regionId ?? null,
        });
      }
      count(kind + '_geoNames');
    }
  }
  return { places, refs, stats, files, mapHashes };
}
