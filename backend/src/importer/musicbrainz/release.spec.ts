import { randomUUID } from 'node:crypto';
import { parseRelease } from './release.js';
import { maxFacts } from './recording.js';
const rec = { id: randomUUID(), title: 'Recording', length: 201 };
const track = {
  id: randomUUID(),
  position: 1,
  number: 'A1',
  length: 202,
  title: 'Track',
  recording: rec,
};
function parse(tracks: unknown[], extra: object = {}) {
  return parseRelease(
    JSON.stringify({
      id: randomUUID(),
      title: 'Release',
      date: '2000-02',
      media: [{ position: 1, tracks, ...extra }],
    }),
  );
}
it('keeps facts separate and accepts only confirmed audio data tracks', () => {
  const row = parse([track], {
    pregap: { position: 0, recording: rec },
    'data-tracks': [
      { position: 2, recording: rec },
      { position: 3, recording: { ...rec, video: true } },
      { position: 4, recording: { ...rec, video: false } },
    ],
  });
  expect(row.stats).toMatchObject({
    videosSkipped: 1,
    dataSkipped: 1,
    pregaps: 1,
    dataAudio: 1,
  });
  expect(row.tracks?.map((t) => t.position)).toEqual([1, 0, 4]);
  expect(row.tracks?.[0]).toMatchObject({
    duration: 202,
    title: 'Track',
    number: 'A1',
    rec: { duration: 201, title: 'Recording' },
  });
  expect(parse([], { 'data-tracks': [track] }).error).toBe('noAudio');
});
it('rejects ambiguous positions and recording writer overflow before persistence', () => {
  for (const bad of [
    { ...track, position: -1 },
    { ...track, recording: {} },
    { ...track, id: '?' },
  ])
    expect(parse([bad]).error).toBe('positions');
  expect(parse([track, { ...track, position: 2 }]).error).toBe('positions');
  expect(parse([track, { ...track, id: randomUUID() }]).error).toBe(
    'positions',
  );
  expect(
    parse([
      {
        ...track,
        recording: {
          ...rec,
          isrcs: Array.from({ length: maxFacts + 1 }, () => null),
        },
      },
    ]).error,
  ).toBe('oversize');
  expect(parse(Array.from({ length: 20001 }, () => null)).error).toBe(
    'oversize',
  );
  expect(parseRelease('{').error).toBe('invalid');
});
