import { randomUUID } from 'node:crypto';
import { facts } from './facts.js';
import { dictionary } from './enrich.js';

const id = randomUUID();
const rock = {
  id: '0e3fc579-2d24-4f20-9dae-736e1ec78798',
  name: 'rock',
  count: 1,
};
it('requires explicit genre opt-in, a matching entry and positive votes', async () => {
  const dict = await dictionary();
  const line = JSON.stringify({
    id,
    tags: [rock],
    genres: [
      rock,
      { ...rock, id: randomUUID() },
      { ...rock, name: 'other' },
      { ...rock, count: 0 },
    ],
  });
  expect(facts(line, [], null)).toMatchObject({
    genres: new Map(),
    issues: new Set(),
  });
  expect(facts(line, [], dict.values)).toMatchObject({
    genres: new Map([['genre:' + rock.id, 'rock']]),
    issues: new Set(['UNCONFIRMED_GENRE']),
  });
  expect(
    facts(JSON.stringify({ id, tags: [rock] }), [], dict.values),
  ).toMatchObject({ genres: new Map() });
});
it('accepts explicit live HTTPS links only', () => {
  const url = {
    type: 'official homepage',
    'target-type': 'url',
    direction: 'forward',
    ended: false,
    url: { resource: 'https://example.org/' },
  };
  const relations = [
    url,
    { ...url, type: 'image' },
    { ...url, ended: true },
    { ...url, direction: 'backward' },
    ...[
      'http://example.org',
      'https://user@example.org',
      'javascript:void(0)',
      'https://example.org/a b',
    ].map((resource) => ({ ...url, url: { resource } })),
  ];
  expect(facts(JSON.stringify({ id, relations }), [], null)).toMatchObject({
    links: [{ uri: url.url.resource, kind: 'OFFICIAL_SITE' }],
  });
});
it('handles invalid input, country conflicts and explicit participation only', () => {
  expect(facts('{', [], null)).toBe('INVALID_JSON');
  expect(facts('{}', [], null)).toBe('INVALID_ARTIST');
  const area = { 'iso-3166-1-codes': ['RU'] };
  expect(facts(JSON.stringify({ id, area, country: 'GB' }), ['RU'], null)).toBe(
    'COUNTRY_CONFLICT',
  );
  expect(facts(JSON.stringify({ id, area }), ['GB'], null)).toBe('filtered');
  const other = randomUUID();
  const m = {
    type: 'member of band',
    'target-type': 'artist',
    direction: 'forward',
    ended: true,
    artist: { id: other },
  };
  expect(
    facts(
      JSON.stringify({
        id,
        area,
        relations: [
          m,
          { ...m, type: 'conductor position' },
          { ...m, artist: { id } },
        ],
      }),
      ['RU'],
      null,
    ),
  ).toMatchObject({ members: [{ other, forward: true }] });
});
