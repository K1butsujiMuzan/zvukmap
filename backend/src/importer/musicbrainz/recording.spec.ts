import { parseRecording, maxFacts } from './recording.js';
const id = '11137c88-a9a2-4ffa-a97d-fb058c6d6ce2';
const parse = (data: object) =>
  parseRecording(
    JSON.stringify({
      id,
      title: ' Test ',
      'artist-credit': [{ artist: { id } }],
      ...data,
    }),
  );
it('validates required fields and excludes only explicit video', () => {
  for (const r of [
    parseRecording(null),
    parseRecording('{'),
    parse({ id: null }),
    parse({ title: ' ' }),
  ])
    expect(r.kind).toBe('invalid');
  expect(parse({ video: true }).kind).toBe('video');
  expect(parse({})).toMatchObject({
    title: 'Test',
    duration: null,
    badDuration: false,
    credits: [id],
  });
});
it('keeps valid facts and bounds arrays', () => {
  expect(
    parse({
      length: 123,
      isrcs: ['usat20003751', 'USAT20003751', '?', null],
      'artist-credit': [{}, { artist: { id } }],
    }),
  ).toMatchObject({
    duration: 123,
    isrcs: ['USAT20003751'],
    badIsrc: 2,
    badCredits: 1,
    credits: [id],
  });
  for (const length of [0, -1, 1.1, 2147483648, '10'])
    expect(parse({ length })).toMatchObject({
      duration: null,
      badDuration: true,
    });
  expect(parse({ isrcs: Array<string>(maxFacts).fill('x') }).kind).toBe(
    'oversize',
  );
});
