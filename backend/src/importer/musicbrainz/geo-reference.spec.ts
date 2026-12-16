import { describe, it, expect } from 'vitest';
import { nearby, type Reference } from '../geography/reference.js';
import { Matcher, type Place } from './matcher.js';
import type { AreaNode } from './areas.js';
import { audit, evidence, searchKey } from './geo-reference.js';

const places: Place[] = ['Россия', 'Первая', 'Вторая', 'Город', 'Город'].map(
  (name, i) => ({
    name,
    id: i + 1,
    mapId: String(i + 1),
    kind: i === 0 ? 'COUNTRY' : i < 3 ? 'REGION' : 'CITY',
    countryId: i ? 1 : null,
    regionId: i >= 3 ? i - 1 : null,
    isoAlpha2: i ? null : 'RU',
    iso3166_2: null,
  }),
);
const region: Reference = {
  geo: '10',
  iso: 'RU-AA',
  country: 'RU',
  names: ['First'],
  admin: 'RU.01',
  regionMapId: null,
};
const city = { ...region, geo: '11', names: ['Город'], regionMapId: '2' };
const refs = new Map([
  [2, region],
  [4, city],
]);
function node(
  id: string,
  type: string,
  name: string,
  parents: string[],
  geo?: string,
): AreaNode {
  return {
    id,
    type,
    names: [{ name }],
    parents,
    countries: type === 'Country' ? ['RU'] : [],
    subdivisions: type === 'Subdivision' ? ['RU-AA'] : [],
    external: geo ? ['geonames:' + geo] : [],
  };
}
const country = node('a', 'Country', 'Russia', []);
const first = node('b', 'Subdivision', 'First Region', ['a'], '10');
const town = node('c', 'City', 'Gorod', ['b'], '11');
const index = (...cities: AreaNode[]) =>
  new Map([country, first, ...cities].map((a) => [a.id, a]));
describe('offline geography references', () => {
  it('does not propagate a new parent to unverified namesakes', () => {
    const data = index({ ...town, names: [{ name: 'Город' }], external: [] });
    const { rows } = audit(data, places, refs);
    expect(rows).toHaveLength(1);
    expect(new Matcher(data, places, [], [], rows).resolve('c')).toEqual(
      new Matcher(data, places).resolve('c'),
    );
  });
  it('narrows homonyms by parent, explicit ID and script', () => {
    expect(searchKey('Минск')).toBe(searchKey('Minsk'));
    const result = audit(index(town), places, refs);
    expect(result.rows.map((r) => r.mapId)).toEqual(['2', '4']);
    expect(result.groups.RU.new_CITY).toBe(1);
    expect(
      audit(index({ ...town, external: [] }), places, refs).rows,
    ).toHaveLength(1);
  });
  it('rejects duplicate claims, wrong parents and wrong levels', () => {
    for (const data of [
      index(town, { ...town, id: 'd' }),
      index(
        { ...town, parents: ['d'] },
        node('d', 'Subdivision', 'Another', ['a'], '12'),
      ),
      index({ ...town, type: 'District' }),
    ]) {
      expect(
        audit(data, places, refs).rows.some((x) => x.kind === 'CITY'),
      ).toBe(false);
    }
  });
  it('requires compatible country, ISO and external IDs', () => {
    expect(evidence({ ...town, countries: ['BY'] }, city)).toBe('codeConflict');
    expect(evidence({ ...town, subdivisions: ['RU-BB'] }, city)).toBe(
      'codeConflict',
    );
    expect(
      evidence({ ...town, external: ['geonames:11', 'geonames:12'] }, city),
    ).toBe('externalConflict');
    expect(
      evidence(
        {
          ...town,
          external: ['geonames:11', 'geonames:10'],
          subdivisions: ['RU-AA'],
        },
        city,
        '10',
      ),
    ).toBe('ok');
  });
  it('rejects swapped, distant and invalid coordinates', () => {
    expect(nearby(53.90192, 27.56468, 53.90019, 27.56653, 15)).toBe(true);
    expect(nearby(53.90192, 27.56468, 27.56653, 53.90019, 15)).toBe(false);
    expect(nearby(91, 0, 91, 0, 15)).toBe(false);
    expect(nearby(53, 27, 54, 27, 15)).toBe(false);
  });
  it('preserves confirmed IDs and fails closed on reassignment', () => {
    const data = index(town);
    const { rows } = audit(data, places, refs);
    const known = {
      sourceCode: 'musicbrainz',
      namespace: 'area_mbid',
      externalId: 'c',
      areaId: 4,
    };
    expect(
      new Matcher(data, places, [], [known], rows).resolve('c').place?.id,
    ).toBe(4);
    expect(
      () => new Matcher(data, places, [], [{ ...known, areaId: 5 }], rows),
    ).toThrow('REFERENCE_CONFLICT');
    expect(
      () =>
        new Matcher(
          data,
          places,
          [],
          [
            {
              sourceCode: 'geonames',
              namespace: 'geonames_id',
              externalId: '11',
              areaId: 5,
            },
          ],
          rows,
        ),
    ).toThrow('REFERENCE_CONFLICT');
  });
});
