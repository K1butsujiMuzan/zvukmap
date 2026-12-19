import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, mkdir, open, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  lines,
  recordingLines,
  recordingLineTooLarge,
  releaseLines,
  releaseLineTooLarge,
  snapshot,
} from './input.js';
import { prepare } from './run.js';

async function collect<T>(input: AsyncIterable<T>) {
  const result = [];
  for await (const line of input) result.push(line);
  return result;
}
it('streams plain and compressed lines, detects bad archives and cancels', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mb-'));
  try {
    await mkdir(join(root, 'mbdump'));
    const file = join(root, 'mbdump', 'artist');
    const archive = join(root, 'test.tar.xz');
    const records = ['я'.repeat(40000), '{}', '{'];
    await writeFile(file, records.join('\n'));
    await writeFile(join(root, 'TIMESTAMP'), '2026-12-12 01:31:52.58973+00\n');
    await writeFile(join(root, 'REPLICATION_SEQUENCE'), '191182\n');
    await writeFile(join(root, 'SCHEMA_SEQUENCE'), '31\n');
    execFileSync(process.platform === 'win32' ? 'tar.exe' : 'bsdtar', [
      '-cJf',
      archive,
      '-C',
      root,
      'TIMESTAMP',
      'REPLICATION_SEQUENCE',
      'SCHEMA_SEQUENCE',
      'mbdump/artist',
    ]);
    const controller = new AbortController();
    const signal = controller.signal;
    expect((await snapshot(archive, signal)).metadata?.schema).toBe('31');
    for (const path of [file, archive])
      expect(await collect(lines(path, signal))).toEqual(records);
    const reader = lines(archive, signal);
    await reader.next();
    controller.abort();
    await expect(reader.next()).rejects.toThrow();
    await writeFile(archive, 'bad');
    await expect(
      collect(lines(archive, new AbortController().signal)),
    ).rejects.toThrow();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it.each([
  ['Recording', recordingLines, recordingLineTooLarge, 16],
  ['Release', releaseLines, releaseLineTooLarge, 32],
] as const)(
  'keeps the byte limit inclusive and emits one marker per oversized %s line',
  async (_entity, read, oversized, limitMiB) => {
    const root = await mkdtemp(join(tmpdir(), 'mb-release-'));
    try {
      const file = join(root, 'release');
      const limit = limitMiB * 2 ** 20;
      const handle = await open(file, 'w');
      try {
        // The first LF begins a new 64 KiB chunk. The following lines
        // cross chunk boundaries and the last one has no terminating LF.
        await handle.write('x', 0);
        await handle.write('\n', limit);
        const afterOversized = limit + 1 + limit + 1;
        await handle.write('\n', afterOversized);
        await handle.write('\n{}\n', afterOversized + 1 + limit + 2);
        await handle.truncate(afterOversized + 1 + limit + 2 + 4 + limit + 3);
      } finally {
        await handle.close();
      }
      const reader = read(file, new AbortController().signal);
      const exact = await reader.next();
      expect(typeof exact.value).toBe('string');
      if (typeof exact.value === 'string')
        expect(exact.value.length).toBe(limit);
      expect(await collect<string | symbol | null>(reader)).toEqual([
        oversized,
        oversized,
        '{}',
        oversized,
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  15000,
);

it('requires a clean archive stream before emitting an unterminated oversized line', async () => {
  const root = await mkdtemp(join(tmpdir(), 'mb-release-'));
  try {
    await mkdir(join(root, 'mbdump'));
    const handle = await open(join(root, 'mbdump', 'release'), 'w');
    try {
      await handle.truncate(48 * 2 ** 20);
    } finally {
      await handle.close();
    }
    const archive = join(root, 'release.tar.xz');
    execFileSync(process.platform === 'win32' ? 'tar.exe' : 'bsdtar', [
      '-cJf',
      archive,
      '-C',
      root,
      'mbdump/release',
    ]);
    const signal = new AbortController().signal;
    expect(await collect(releaseLines(archive, signal))).toEqual([
      releaseLineTooLarge,
    ]);
    const truncated = await open(archive, 'r+');
    try {
      await truncated.truncate(Math.floor((await truncated.stat()).size * 0.8));
    } finally {
      await truncated.close();
    }
    const reader = releaseLines(archive, signal);
    await expect(reader.next()).rejects.toThrow('ARCHIVE_ERROR');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}, 15000);
it('validates, filters, preserves geography and excludes birth years', () => {
  const record = {
    id: randomUUID(),
    type: 'Person',
    country: 'RU',
    name: 'A',
    'begin-area': { name: 'B' },
    'life-span': { begin: '1990' },
    relations: [
      {
        type: 'member of band',
        direction: 'forward',
        'target-type': 'artist',
        artist: { id: randomUUID() },
      },
    ],
  };
  const line = JSON.stringify(record);
  expect(prepare(line, ['JP']).result).toBe('filtered');
  expect(prepare(line, ['JP', 'RU']).result).toMatchObject({
    kind: 'PERSON',
    from: undefined,
    a: { beginArea: { name: 'B' } },
  });
  expect(prepare('{', []).result).toBe('INVALID_JSON');
  expect(prepare('{}', []).result).toBe('INVALID_ARTIST');
  expect(
    prepare(JSON.stringify({ ...record, relations: [] }), []).result,
  ).toMatchObject({ kind: 'PERSON' });
});

it.each([
  ['Person', 'PERSON'],
  ['Group', 'GROUP'],
  ['Choir', 'GROUP'],
  ['Orchestra', 'GROUP'],
])('accepts a sparse %s profile', (type, kind) => {
  expect(
    prepare(JSON.stringify({ id: randomUUID(), type, name: '[A]' }), []).result,
  ).toMatchObject({ kind });
});

it.each(['Other', null])('requires musical evidence for type %s', (type) => {
  const record = { id: randomUUID(), type, name: 'A' };
  expect(prepare(JSON.stringify(record), []).result).toBe('UNCONFIRMED_ROLE');
  const relations = [
    {
      type: 'member of band',
      direction: 'forward',
      'target-type': 'artist',
      artist: { id: randomUUID() },
    },
  ];
  expect(
    prepare(JSON.stringify({ ...record, relations }), []).result,
  ).toMatchObject({ kind: null });
});

it('excludes explicit non-catalog entities and scopes country conflicts to country selection', () => {
  const record = { id: randomUUID(), type: 'Person', name: 'A' };
  const classify = (overrides: object, countries: string[] = []) =>
    prepare(JSON.stringify({ ...record, ...overrides }), countries).result;
  expect(classify({ type: 'Character' })).toBe('CHARACTER');
  expect(classify({ disambiguation: 'non-musical person' })).toBe(
    'NON_MUSICAL_ARTIST',
  );
  expect(
    classify({ disambiguation: 'photographer and musician' }),
  ).toMatchObject({ kind: 'PERSON' });
  expect(
    classify({ id: '89ad4ac3-39f7-470e-963a-56509c546377', name: 'renamed' }),
  ).toBe('SPECIAL_PURPOSE_ARTIST');
  const conflict = { country: 'RU', area: { 'iso-3166-1-codes': ['JP'] } };
  expect(classify(conflict, ['RU'])).toBe('COUNTRY_CONFLICT');
  expect(classify(conflict)).toMatchObject({ kind: 'PERSON' });
});
