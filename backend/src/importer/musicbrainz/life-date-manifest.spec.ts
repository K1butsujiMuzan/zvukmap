import { mkdtemp, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  openLifeDateManifest,
  prepareLifeDateManifest,
} from './life-date-manifest.js';

it('resumes extraction at a durable line and finds conflicting duplicates across checkpoints', async () => {
  const root = await mkdtemp(join(tmpdir(), 'task042-manifest-'));
  try {
    const file = join(root, 'artist.jsonl');
    const manifest = join(root, 'manifest.sqlite');
    const person = (end: string) =>
      JSON.stringify({
        id: 'c420a2c2-0ae9-11ed-861d-0242ac120002',
        type: 'Person',
        'life-span': { begin: '1820', end },
      });
    await writeFile(
      file,
      Array(5000).fill(person('1948')).concat(person('1949')).join('\n'),
    );
    const cancel = new AbortController();
    await expect(
      prepareLifeDateManifest(file, manifest, null, cancel.signal, (line) => {
        if (line === 5000) cancel.abort();
      }),
    ).rejects.toThrow();
    expect(() => openLifeDateManifest(manifest)).toThrow('Finish preparing');
    const result = await prepareLifeDateManifest(
      file,
      manifest,
      null,
      new AbortController().signal,
    );
    expect(result).toMatchObject({ line: 5001, finished: 'EOF' });
    const reader = openLifeDateManifest(manifest);
    try {
      expect(reader.batch(0, 10)).toMatchObject([
        { line: 1, deathYear: 1948, conflicting: 1 },
      ]);
      expect(reader.batch(1, 10)).toEqual([]);
    } finally {
      reader.close();
    }
    await writeFile(file, person('1948'));
    await expect(
      prepareLifeDateManifest(
        file,
        manifest,
        null,
        new AbortController().signal,
      ),
    ).rejects.toThrow('same archive');
  } finally {
    for (const file of [
      'artist.jsonl',
      'manifest.sqlite',
      'manifest.sqlite-journal',
    ])
      await rm(join(root, file), { force: true });
    await rmdir(root);
  }
});
