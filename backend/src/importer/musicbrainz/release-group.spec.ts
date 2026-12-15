import { randomUUID } from 'node:crypto';
import { firstYear, parseGroup } from './release-group.js';
const group = {
  id: randomUUID(),
  title: 'Test',
  'artist-credit': [{ artist: { id: randomUUID() } }],
};
it.each([
  ['Album', 'ALBUM'],
  ['Single', 'SINGLE'],
  ['EP', 'EP'],
  ['Other', 'OTHER'],
  ['Broadcast', 'OTHER'],
  ['Unknown', null],
  [null, null],
])('maps %s without inferring kind from compilation', (type, kind) => {
  expect(
    parseGroup(
      JSON.stringify({
        ...group,
        'primary-type': type,
        'secondary-types': ['Compilation'],
      }),
    ),
  ).toMatchObject({ kind, compilation: true, year: null, badDate: false });
});
it('accepts only valid dates at the supplied precision', () => {
  for (const value of ['2000', '2000-02', '2000-02-29'])
    expect(firstYear(value)).toBe(2000);
  for (const value of [null, undefined, ''])
    expect(firstYear(value)).toBeNull();
  for (const value of [
    '0000',
    '2001-02-29',
    '2020-00',
    '2000-13',
    '2000-01-00',
    '19',
    2000,
  ])
    expect(firstYear(value)).toBeUndefined();
});
it('rejects broken lines, blank titles and credits without explicit artist MBIDs', () => {
  for (const line of [
    null,
    '{',
    ...[
      { id: 'bad' },
      { title: ' ' },
      { title: 'a\0' },
      { 'artist-credit': [] },
      { 'artist-credit': [{ artist: { name: 'Test' } }] },
    ].map((x) => JSON.stringify({ ...group, ...x })),
  ])
    expect(parseGroup(line).error).toBeTruthy();
});
