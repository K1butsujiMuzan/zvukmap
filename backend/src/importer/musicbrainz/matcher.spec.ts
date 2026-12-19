import { randomUUID } from 'node:crypto';
import { Matcher, type Place } from './matcher.js';
import { parseArea, type AreaNode } from './areas.js';
import { facts } from './geography.js';
import { prepare } from './run.js';
import { isoCountries } from '../geography/iso.js';

const place = (
  id: number,
  name: string,
  countryId: number | null = null,
  regionId: number | null = null,
): Place => ({
  id,
  name,
  mapId: String(id),
  countryId,
  regionId,
  kind: !countryId ? 'COUNTRY' : regionId ? 'CITY' : 'REGION',
  isoAlpha2: countryId ? null : name,
  iso3166_2: null,
});
const ru = place(1, 'RU'),
  by = place(2, 'BY'),
  sve = place(3, 'Свердловская область', 1),
  city = place(4, 'Екатеринбург', 1, 3);
const places = [
  ru,
  by,
  sve,
  city,
  place(5, 'Другой', 1),
  place(6, city.name, 1, 5),
  place(7, city.name, 2, 8),
  place(8, 'Минская область', 2),
];
function area(
  id: string,
  type: string,
  names: string[],
  parents: string[] = [],
  countries: string[] = [],
): AreaNode {
  return {
    id,
    type,
    names: names.map((name) => ({ name })),
    parents,
    countries,
    subdivisions: [],
    external: [],
  };
}
const country = area('ru', 'Country', ['Russia'], [], ['RU']);
const region = area('sve', 'Subdivision', [sve.name], ['ru']);
const town = area('town', 'City', ['Yekaterinburg', city.name], ['sve']);
function matcher(extra: AreaNode[] = [], map = places) {
  return new Matcher(
    new Map([country, region, town, ...extra].map((n) => [n.id, n])),
    map,
  );
}
it('maps ISO, subdivision and alias only within the country and region', () => {
  const m = matcher();
  expect(m.resolve('ru').place).toBe(ru);
  expect(m.resolve('sve').place).toBe(sve);
  expect(m.resolve('town').place).toBe(city);
  expect(isoCountries.size).toBe(234);
  expect(isoCountries.get('SDS')?.isoAlpha3).toBe('SSD');
  expect(isoCountries.has('KOS')).toBe(false);
});

it('matches a subdivision by verified ISO and rejects conflicting ISO targets', () => {
  const coded = { ...sve, iso3166_2: 'RU-SVE' };
  const other = { ...place(5, 'Другой', 1), iso3166_2: 'RU-OTH' };
  const node = { ...region, names: [], subdivisions: ['RU-SVE'] };
  const map = [ru, coded, other];
  expect(matcher([node], map).resolve('sve')).toMatchObject({
    place: coded,
    method: 'EXACT_CODE',
  });
  expect(
    matcher([{ ...node, subdivisions: ['RU-SVE', 'RU-OTH'] }], map).resolve(
      'sve',
    ),
  ).toEqual({ reason: 'CONFLICT' });
});
it('keeps only common ancestors for ambiguous cities and multiple parents', () => {
  const m = matcher([
    { ...town, parents: ['ru'] },
    area('two', 'City', [city.name], ['sve', 'other']),
    area('other', 'Subdivision', ['Другой'], ['ru']),
  ]);
  for (const id of ['town', 'two'])
    expect(m.resolve(id)).toMatchObject({ place: ru, reason: 'AMBIGUOUS' });
  expect(
    matcher([], [...places, place(9, city.name, 1, 3)]).resolve('town'),
  ).toMatchObject({ place: sve, reason: 'AMBIGUOUS' });
});
it('rejects cycles, conflicting countries and absent parents', () => {
  expect(matcher([{ ...town, parents: ['town'] }]).resolve('town')).toEqual({
    reason: 'CYCLE',
  });
  expect(
    matcher([{ ...town, parents: ['absent'] }]).resolve('town').place,
  ).toBeUndefined();
  expect(matcher([{ ...town, countries: ['BY'] }]).resolve('town').reason).toBe(
    'CONFLICT',
  );
});
it.each([
  ['f310740c-ad62-48c0-839b-e86581b9f464', 'RU-MOW', '1159151585', 'Москва'],
  [
    '808e1ef8-5390-4300-a615-c4df977cc349',
    'RU-SPE',
    '1159151291',
    'Санкт-Петербург',
  ],
])('resolves a federal city once %s', (id, code, mapId, name) => {
  const node = { ...area(id, 'City', [name], ['ru']), subdivisions: [code] };
  const p = { ...place(11, name, 1, 10), mapId };
  expect(
    matcher(
      [node],
      [ru, { ...place(10, name, 1), mapId: code, iso3166_2: code }, p],
    ).resolve(id).place,
  ).toBe(p);
});
it('takes only current backward parents and validated links', () => {
  const parent = randomUUID();
  const r = {
    type: 'part of',
    direction: 'backward',
    'target-type': 'area',
    area: { id: parent },
    ended: false,
  };
  const node = parseArea({
    id: randomUUID(),
    name: 'City',
    type: 'City',
    relations: [
      r,
      { ...r, direction: 'forward', area: { id: randomUUID() } },
      { ...r, ended: true, area: { id: randomUUID() } },
      {
        type: 'wikidata',
        direction: 'forward',
        'target-type': 'url',
        ended: false,
        url: { resource: 'https://www.wikidata.org/wiki/Q887' },
      },
    ],
  });
  expect(node.parents).toEqual([parent]);
  expect(node.external).toEqual(['wikidata:Q887']);
  const m = new Matcher(
    new Map([
      [node.id, node],
      [parent, region],
      ['ru', country],
    ]),
    places,
    [],
    [
      {
        sourceCode: 'wikidata',
        namespace: 'wikidata_id',
        externalId: 'Q887',
        areaId: 4,
      },
    ],
  );
  expect(m.resolve(node.id).place).toBe(city);
});
function getFacts(data: object) {
  const { result } = prepare(
    JSON.stringify({ id: randomUUID(), name: 'Test', type: 'Person', ...data }),
    [],
  );
  if (typeof result === 'string') throw new Error(result);
  return facts(result, matcher());
}
it('keeps country only, no geography, conflicts and distinct biographical facts', () => {
  expect(getFacts({})).toEqual([]);
  expect(getFacts({ country: 'RU' })[0].result.place).toBe(ru);
  expect(
    getFacts({ country: 'RU', area: { 'iso-3166-1-codes': ['BY'] } })[0].result,
  ).toEqual({ reason: 'CONFLICT' });
  const ref = { 'iso-3166-1-codes': ['RU'] };
  const data = { area: ref, 'begin-area': ref, 'end-area': ref };
  expect(getFacts(data).map((f) => f.relation)).toEqual([
    'ASSOCIATED_AREA',
    'BIRTH',
    'DEATH',
  ]);
  expect(getFacts({ ...data, type: 'Group' }).map((f) => f.relation)).toEqual([
    'ASSOCIATED_AREA',
    'FORMATION',
    'DISSOLUTION',
  ]);
});
