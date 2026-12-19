import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { identity, lines, snapshot } from './input.js';
import { personLifeYears } from './life-dates.js';

const checkpointSchema = z.object({
  version: z.literal(1),
  sha256: z.hash('sha256'),
  maxLines: z.int().positive().nullable(),
  asOfYear: z.int().positive(),
  line: z.int().nonnegative(),
  invalid: z.int().nonnegative(),
  finished: z.enum(['EOF', 'LIMIT']).nullable(),
});
const rowSchema = z.object({
  id: z.uuid().transform((id) => id.toLowerCase()),
  type: z.string().nullish(),
  'life-span': z
    .object({
      begin: z.string().trim().nullish(),
      end: z.string().trim().nullish(),
      ended: z.boolean().nullish(),
    })
    .nullish(),
});
const candidateSchema = z.object({
  line: z.int().positive(),
  mbid: z.uuid(),
  birthYear: z.int().nullable(),
  deathYear: z.int().nullable(),
  invalid: z.int(),
  conflicting: z.int(),
});
export type LifeDateCandidate = z.infer<typeof candidateSchema>;

function readCheckpoint(db: DatabaseSync) {
  const row = db.prepare('SELECT value FROM progress WHERE id = 1').get();
  return row ? checkpointSchema.parse(JSON.parse(String(row.value))) : null;
}

function parseLine(line: string | null) {
  if (line === null) return null;
  try {
    const raw: unknown = JSON.parse(line);
    const result = rowSchema.safeParse(raw);
    if (result.success) return { artist: result.data, invalid: false };
    // Keep an identifiable malformed Person in the duplicate check.
    const identity = rowSchema.pick({ id: true, type: true }).safeParse(raw);
    return identity.success
      ? { artist: { ...identity.data, 'life-span': null }, invalid: true }
      : null;
  } catch {
    return null;
  }
}

export async function prepareLifeDateManifest(
  file: string,
  manifest: string,
  maxLines: number | null,
  signal: AbortSignal,
  onProgress: (line: number) => void = () => undefined,
) {
  if (file === manifest) throw new Error('Use a separate SQLite manifest path');
  const source = await snapshot(file, signal);
  const db = new DatabaseSync(manifest);
  try {
    db.exec(`
      PRAGMA cache_size = -8192;
      CREATE TABLE IF NOT EXISTS progress (
        id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS identities (
        line INTEGER PRIMARY KEY, mbid TEXT NOT NULL UNIQUE, person INTEGER NOT NULL,
        birth_year INTEGER, death_year INTEGER, invalid INTEGER NOT NULL,
        conflicting INTEGER NOT NULL DEFAULT 0
      );
    `);
    const saved = readCheckpoint(db);
    if (
      saved &&
      (saved.sha256 !== source.sha256 || saved.maxLines !== maxLines)
    )
      throw new Error('Manifest requires the same archive and line limit');
    const state = saved ?? {
      version: 1 as const,
      sha256: source.sha256,
      maxLines,
      asOfYear: source.metadata
        ? Number(source.metadata.timestamp.slice(0, 4))
        : new Date().getUTCFullYear(),
      line: 0,
      invalid: 0,
      finished: null,
    };
    if (state.finished) return state;
    const save = db.prepare(`
      INSERT INTO progress(id, value) VALUES (1, ?)
      ON CONFLICT(id) DO UPDATE SET value = excluded.value
    `);
    const insert = db.prepare(`
      INSERT INTO identities(line, mbid, person, birth_year, death_year, invalid)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(mbid) DO UPDATE SET
        conflicting = 1, person = max(identities.person, excluded.person)
      WHERE (identities.person, identities.birth_year, identities.death_year, identities.invalid)
          IS NOT (excluded.person, excluded.birth_year, excluded.death_year, excluded.invalid)
    `);
    const resumeAt = state.line;
    let position = 0;
    let expected = JSON.stringify(saved);
    db.exec('BEGIN IMMEDIATE');
    try {
      if (JSON.stringify(readCheckpoint(db)) !== expected)
        throw new Error('Manifest checkpoint changed during preparation');
      if (!saved) save.run(JSON.stringify(state));
      if (maxLines === null || state.line < maxLines) {
        for await (const line of lines(file, signal)) {
          if (++position <= resumeAt) continue;
          const parsed = parseLine(line);
          if (parsed) {
            const person = parsed.artist.type === 'Person';
            const years =
              person && !parsed.invalid
                ? personLifeYears(parsed.artist['life-span'], state.asOfYear)
                : null;
            const invalid = person && !years;
            if (invalid) state.invalid++;
            insert.run(
              position,
              parsed.artist.id,
              Number(person),
              years?.birthYear ?? null,
              years?.deathYear ?? null,
              Number(invalid),
            );
          } else state.invalid++;
          state.line = position;
          if (state.line % 5000 === 0) {
            if (source.before !== (await identity(file)))
              throw new Error('INPUT_CHANGED');
            expected = JSON.stringify(state);
            save.run(expected);
            db.exec('COMMIT');
            onProgress(state.line);
            db.exec('BEGIN IMMEDIATE');
            if (JSON.stringify(readCheckpoint(db)) !== expected)
              throw new Error('Manifest checkpoint changed during preparation');
          }
          if (state.line === maxLines) break;
        }
        if (position < resumeAt)
          throw new Error('Archive is shorter than its checkpoint');
      }
      signal.throwIfAborted();
      if (source.before !== (await identity(file)))
        throw new Error('INPUT_CHANGED');
      const finished = {
        ...state,
        finished: maxLines === state.line ? 'LIMIT' : 'EOF',
      };
      save.run(JSON.stringify(finished));
      db.exec('COMMIT');
      return checkpointSchema.parse(finished);
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
}

export function openLifeDateManifest(file: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const state = readCheckpoint(db);
    if (!state?.finished)
      throw new Error('Finish preparing the manifest first');
    const select = db.prepare(`
      SELECT line, mbid, birth_year AS birthYear, death_year AS deathYear, invalid, conflicting
      FROM identities WHERE line > ? AND person = 1
        AND (birth_year IS NOT NULL OR death_year IS NOT NULL OR invalid = 1 OR conflicting = 1)
      ORDER BY line LIMIT ?
    `);
    return {
      state,
      batch: (after: number, take: number) =>
        candidateSchema.array().parse(select.all(after, take)),
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
