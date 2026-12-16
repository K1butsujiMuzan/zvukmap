import { createReadStream } from 'node:fs';
import { mkdir, open, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { normalizePlayback } from '../../catalog/playback-policy.js';
import {
  playbackManifestSchema,
  runPlaybackManifest,
} from '../playback-manifest.js';
import {
  archiveMetadata,
  identity,
  recordingLines,
  releaseLines,
  snapshot,
} from './input.js';
import type { PlaybackCatalog } from './playback-catalog.js';
import {
  compareMbids,
  readPlaybackRecording,
  sourceRecordings,
  type Claim,
  type PlaybackEntity,
} from './playback-source.js';

type Manifest = z.output<typeof playbackManifestSchema>;
type Entry = Manifest['entries'][number];
type Catalog = Pick<
  PlaybackCatalog,
  'connect' | 'recordings' | 'owners' | 'sqlQueries'
>;
type Match = Awaited<ReturnType<Catalog['recordings']>>[number];
type Input = { entity: PlaybackEntity; path: string };
type Options = {
  inputs: Input[];
  output: string;
  batch: number;
  maxLines?: number;
  countries?: string[];
  timestamp?: string;
  hashInputs?: boolean;
  automatic?: { connectionString: string; limit: number; apply: boolean };
  approvals?: Manifest;
  signal: AbortSignal;
};

const manifestBytes = 256 * 1024;
const rulesVersion = 1;
const identityKey = ({ namespace, id }: Pick<Claim, 'namespace' | 'id'>) =>
  JSON.stringify([namespace, id]);

export async function readApprovals(file: string): Promise<Manifest> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const chunk of createReadStream(file)) {
    const bytes = chunk as Buffer;
    size += bytes.length;
    if (size > manifestBytes) throw new Error('MANIFEST_TOO_LARGE');
    chunks.push(bytes);
  }
  return playbackManifestSchema.parse(
    JSON.parse(
      Buffer.concat(chunks)
        .toString('utf8')
        .replace(/^\uFEFF/u, ''),
    ),
  );
}

function approvalsByIdentity(manifest?: Manifest) {
  const entries = new Map<string, { entry: Entry; confirmed: boolean }>();
  const isrcs = new Map<string, Set<string>>();
  if (!manifest) return { entries, isrcs };
  if (new Date(manifest.observedAt) > new Date())
    throw new Error('OBSERVATION_IN_FUTURE');
  for (const entry of manifest.entries) {
    const target = normalizePlayback(entry.platform, entry.kind, entry.uri);
    if (
      !target ||
      entry.kind !== 'EXTERNAL_LINK' ||
      entry.action !== 'publish' ||
      (entry.expiresAt && Date.parse(entry.expiresAt) <= Date.now())
    )
      throw new Error('INVALID_APPROVAL');
    const key = identityKey(target);
    if (entries.has(key)) throw new Error('DUPLICATE_APPROVAL');
    entries.set(key, {
      entry: { ...entry, uri: target.uri },
      confirmed: false,
    });
    if (entry.isrc) {
      const codes = isrcs.get(entry.recordingMbid) ?? new Set<string>();
      codes.add(entry.isrc);
      isrcs.set(entry.recordingMbid, codes);
    }
  }
  return { entries, isrcs };
}

function increment(counts: Record<string, number>, name: string) {
  counts[name] = (counts[name] ?? 0) + 1;
}

function bucket(
  byPlatform: Record<string, number>,
  byCountry: Record<string, number>,
  claim: Claim,
  countries: string[],
) {
  increment(byPlatform, claim.platform);
  for (const country of countries.length ? countries : ['UNKNOWN'])
    increment(byCountry, country);
}

async function ingest(
  work: DatabaseSync,
  options: Options,
  reject: (reason: string) => void,
) {
  const seen = work.prepare('INSERT OR IGNORE INTO seen(mbid) VALUES (?)');
  const hasClaims = work.prepare(
    'UPDATE seen SET details = 1 WHERE mbid = ? AND details = 0',
  );
  const addClaim = work.prepare(
    'INSERT INTO claim(mbid, namespace, external_id, payload) VALUES (?, ?, ?, ?)',
  );
  const owner = work.prepare(`
    INSERT INTO identity(namespace, external_id, mbid) VALUES (?, ?, ?)
    ON CONFLICT(namespace, external_id) DO UPDATE SET conflicted = 1
    WHERE identity.mbid <> excluded.mbid AND identity.conflicted = 0
  `);
  const reports = [];
  let replication: string | undefined;
  for (const input of options.inputs) {
    const before = await identity(input.path);
    const provenance = options.hashInputs
      ? await snapshot(input.path, options.signal)
      : {
          before,
          sha256: null,
          metadata: await archiveMetadata(input.path, options.signal),
        };
    if (provenance.metadata) {
      const key = `${provenance.metadata.replication}/${provenance.metadata.schema}`;
      if (replication && replication !== key)
        throw new Error('INCOMPATIBLE_DUMPS');
      replication = key;
    }
    const timestamp = provenance.metadata
      ? new Date(provenance.metadata.timestamp).toISOString()
      : options.timestamp;
    if (!timestamp) throw new Error('TIMESTAMP_REQUIRED_FOR_JSONL');
    const report = {
      entity: input.entity,
      file: basename(input.path),
      sha256: provenance.sha256,
      bytes: (await stat(input.path)).size,
      timestamp,
      metadata: provenance.metadata,
      lines: 0,
      recordingOccurrences: 0,
      structuralClaims: 0,
      stop: 'EOF',
    };
    const lines =
      input.entity === 'recording'
        ? recordingLines(input.path, options.signal)
        : releaseLines(input.path, options.signal);
    work.exec('BEGIN');
    for await (const line of lines) {
      report.lines++;
      let raw: unknown;
      if (typeof line !== 'string') {
        reject(line === null ? 'INVALID_ENCODING' : 'OVERSIZED_LINE');
      } else {
        try {
          raw = JSON.parse(line);
        } catch {
          reject('INVALID_JSON');
        }
        if (raw !== undefined) {
          for (const row of sourceRecordings(
            raw,
            input.entity,
            report.lines,
            reject,
          )) {
            report.recordingOccurrences++;
            readPlaybackRecording(
              row.value,
              row.position,
              (id) => seen.run(id),
              (claim) => {
                hasClaims.run(claim.recordingMbid);
                owner.run(claim.namespace, claim.id, claim.recordingMbid);
                addClaim.run(
                  claim.recordingMbid,
                  claim.namespace,
                  claim.id,
                  JSON.stringify({
                    ...claim,
                    origin: {
                      ...claim.origin,
                      timestamp,
                      file: report.file,
                      sha256: report.sha256,
                    },
                  }),
                );
                report.structuralClaims++;
              },
              reject,
            );
          }
        }
      }
      if (report.lines === options.maxLines) {
        report.stop = 'MAX_LINES';
        break;
      }
      if (report.lines % 1000 === 0) work.exec('COMMIT; BEGIN');
    }
    work.exec('COMMIT');
    if (before !== provenance.before || before !== (await identity(input.path)))
      throw new Error('INPUT_CHANGED');
    reports.push(report);
  }
  return reports;
}

async function joinCatalog(
  work: DatabaseSync,
  catalog: Catalog,
  options: Options,
  isrcs: Map<string, Set<string>>,
) {
  const next = work.prepare(
    'SELECT mbid, details FROM seen WHERE mbid > ? ORDER BY mbid LIMIT ?',
  );
  const save = work.prepare('INSERT INTO matched(mbid, payload) VALUES (?, ?)');
  let uniqueRecordingMbids = 0;
  let matchedRecordingMbids = 0;
  let after = '';
  for (;;) {
    options.signal.throwIfAborted();
    const rows = next.all(after, options.batch) as {
      mbid: string;
      details: number;
    }[];
    if (!rows.length) break;
    after = rows[rows.length - 1].mbid;
    const matches = await catalog.recordings(
      rows.map(({ mbid, details }) => ({
        mbid,
        details: Boolean(details),
        isrcs: [...(isrcs.get(mbid) ?? [])],
      })),
    );
    const needsDetails = new Set(
      rows.filter(({ details }) => details).map(({ mbid }) => mbid),
    );
    work.exec('BEGIN');
    for (const match of matches) {
      if (needsDetails.has(match.mbid))
        save.run(match.mbid, JSON.stringify(match));
    }
    work.exec('COMMIT');
    uniqueRecordingMbids += rows.length;
    matchedRecordingMbids += matches.length;
  }
  return { uniqueRecordingMbids, matchedRecordingMbids };
}

function matchRejection(
  match: Match | null,
  claim: Claim,
  conflict: boolean,
  countries?: string[],
) {
  if (conflict) return 'DUMP_ID_CONFLICT';
  if (!match) return 'RECORDING_NOT_FOUND';
  if (
    !claim.artistMbids ||
    claim.artistMbids.length !== match.artistMbids.length ||
    !claim.artistMbids.every((id) => match.artistMbids.includes(id))
  )
    return 'CREDIT_MISMATCH';
  if (
    countries &&
    !countries.some((country) => match.countries.includes(country))
  )
    return 'COUNTRY_FILTER';
}

async function emitCandidates(
  work: DatabaseSync,
  catalog: Catalog,
  options: Options,
  approved: ReturnType<typeof approvalsByIdentity>['entries'],
  reject: (reason: string) => void,
) {
  const candidatesPath = join(options.output, 'candidates.jsonl');
  const provenancePath = join(options.output, 'provenance.jsonl');
  const rejectedPath = join(options.output, 'rejected-claims.jsonl');
  const next = work.prepare(`
    SELECT c.seq, c.payload AS claim, i.conflicted, m.payload AS match
    FROM claim c JOIN identity i USING(namespace, external_id)
    LEFT JOIN matched m ON m.mbid = c.mbid
    WHERE c.seq > ? ORDER BY c.seq LIMIT ?
  `);
  const accept = work.prepare(
    'INSERT OR IGNORE INTO accepted(namespace, external_id) VALUES (?, ?)',
  );
  await using candidateFile = await open(candidatesPath, 'wx');
  await using provenanceFile = await open(provenancePath, 'wx');
  await using rejectedFile = await open(rejectedPath, 'wx');
  const byPlatform: Record<string, number> = {};
  const byCountry: Record<string, number> = {};
  const confirmedByPlatform: Record<string, number> = {};
  const confirmedByCountry: Record<string, number> = {};
  const selectLink = work.prepare(
    'INSERT INTO selected(seq, recording_id) VALUES (?,?)',
  );
  let candidates = 0;
  let duplicates = 0;
  let after = 0;
  for (;;) {
    options.signal.throwIfAborted();
    const rows = next.all(after, options.batch) as {
      seq: number;
      claim: string;
      conflicted: number;
      match: string | null;
    }[];
    if (!rows.length) break;
    after = rows[rows.length - 1].seq;
    const rejected: string[] = [];
    const rejectClaim = (reason: string, claim: Claim) => {
      reject(reason);
      if (reason !== 'COUNTRY_FILTER')
        rejected.push(JSON.stringify({ reason, ...claim }));
    };
    const pending = rows.flatMap((row) => {
      const claim = JSON.parse(row.claim) as Claim;
      const match =
        row.match === null ? null : (JSON.parse(row.match) as Match);
      const reason = matchRejection(
        match,
        claim,
        Boolean(row.conflicted),
        options.countries,
      );
      if (reason) rejectClaim(reason, claim);
      return match && !reason ? [{ claim, match, seq: row.seq }] : [];
    });
    const ids = new Map(
      pending.map(({ claim }) => [
        identityKey(claim),
        { namespace: claim.namespace, id: claim.id },
      ]),
    );
    const owners = new Map<string, Set<number>>();
    for (const row of ids.size ? await catalog.owners([...ids.values()]) : []) {
      const key = identityKey(row);
      const recordings = owners.get(key) ?? new Set<number>();
      recordings.add(row.recordingId);
      owners.set(key, recordings);
    }
    const output: string[] = [];
    const provenance: string[] = [];
    work.exec('BEGIN');
    for (const { claim, match, seq } of pending) {
      const key = identityKey(claim);
      const foreign = owners.get(key);
      if (foreign && (foreign.size !== 1 || !foreign.has(match.recordingId))) {
        rejectClaim('CATALOG_ID_CONFLICT', claim);
        continue;
      }
      const { origin, ...candidate } = claim;
      provenance.push(
        JSON.stringify({
          recordingMbid: claim.recordingMbid,
          namespace: claim.namespace,
          id: claim.id,
          uri: claim.uri,
          origin,
        }),
      );
      if (accept.run(claim.namespace, claim.id).changes) {
        if (options.automatic && candidates < options.automatic.limit)
          selectLink.run(seq, match.recordingId);
        candidates++;
        bucket(byPlatform, byCountry, claim, match.countries);
        output.push(
          JSON.stringify({
            ...candidate,
            countries: match.countries,
            origin,
          }),
        );
      } else {
        duplicates++;
      }
      const approval = approved.get(key);
      if (approval && !approval.confirmed) {
        const entry = approval.entry;
        if (
          entry.recordingMbid === claim.recordingMbid &&
          entry.uri === claim.uri &&
          [...new Set(entry.artistMbids)].sort(compareMbids).join() ===
            claim.artistMbids?.join() &&
          (!entry.isrc || match.isrcs.includes(entry.isrc))
        ) {
          approval.confirmed = true;
          bucket(
            confirmedByPlatform,
            confirmedByCountry,
            claim,
            match.countries,
          );
        }
      }
    }
    work.exec('COMMIT');
    if (output.length) await candidateFile.writeFile(output.join('\n') + '\n');
    if (provenance.length)
      await provenanceFile.writeFile(provenance.join('\n') + '\n');
    if (rejected.length)
      await rejectedFile.writeFile(rejected.join('\n') + '\n');
  }
  return {
    candidates,
    duplicates,
    byPlatform,
    byCountry,
    confirmedByPlatform,
    confirmedByCountry,
    candidatesBytes: (await stat(candidatesPath)).size,
    provenanceBytes: (await stat(provenancePath)).size,
    rejectedClaimsBytes: (await stat(rejectedPath)).size,
  };
}

async function publishDirect(
  work: DatabaseSync,
  options: NonNullable<Options['automatic']>,
  { output, signal, batch }: Options,
) {
  const empty = () => ({
    ready: 0,
    published: 0,
    unchanged: 0,
    conflict: 0,
    skipped: 0,
    revoked: 0,
  });
  const report = {
    mode: options.apply ? 'apply' : 'dry-run',
    limit: options.limit,
    selected: 0,
    totals: empty(),
    byPlatform: {} as Record<string, ReturnType<typeof empty>>,
    reasons: {} as Record<string, number>,
  };
  const next = work.prepare(
    'SELECT s.seq,s.recording_id AS recordingId,c.payload FROM selected s JOIN claim c ON c.seq=s.seq WHERE s.seq>? ORDER BY s.seq LIMIT ?',
  );
  await using log = await open(join(output, 'automatic.jsonl'), 'wx');
  let cursor = 0;
  for (;;) {
    signal.throwIfAborted();
    const rows = next.all(cursor, Math.min(batch, 100)) as {
      seq: number;
      recordingId: number;
      payload: string;
    }[];
    if (!rows.length) break;
    cursor = rows[rows.length - 1].seq;
    const selected = rows.map(({ payload, recordingId }) => ({
      claim: JSON.parse(payload) as Claim,
      recordingId,
    }));
    const manifest = playbackManifestSchema.parse({
      version: 1,
      observedAt: new Date().toISOString(),
      entries: selected.map(({ claim }) => ({
        recordingMbid: claim.recordingMbid,
        artistMbids: claim.artistMbids,
        platform: claim.platform,
        kind: 'EXTERNAL_LINK',
        uri: claim.uri,
        evidence: ['https://musicbrainz.org/recording/' + claim.recordingMbid],
        note: 'MusicBrainz direct recording relation. Availability unchecked.',
      })),
    });
    const result = await runPlaybackManifest(
      options.connectionString,
      manifest,
      options.apply,
      selected.map(({ claim, recordingId }) => ({
        origin: claim.origin,
        recordingId,
      })),
    );
    const lines = result.entries.map((entry, index) => {
      const { platform, outcome, reason } = entry;
      const counts = (report.byPlatform[platform] ??= empty());
      counts[outcome]++;
      report.totals[outcome]++;
      if (reason) increment(report.reasons, reason);
      return JSON.stringify({
        ...entry,
        row: ++report.selected,
        uri: selected[index].claim.uri,
      });
    });
    await log.writeFile(lines.join('\n') + '\n');
  }
  return report;
}

export async function extractPlayback(options: Options, catalog: Catalog) {
  const started = performance.now();
  const { entries, isrcs } = approvalsByIdentity(options.approvals);
  await mkdir(options.output);
  const workPath = join(options.output, '.work.sqlite');
  const work = new DatabaseSync(workPath);
  try {
    work.exec(`
      PRAGMA cache_size = -8192;
      PRAGMA temp_store = FILE;
      CREATE TABLE seen(mbid TEXT PRIMARY KEY, details INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID;
      CREATE TABLE matched(mbid TEXT PRIMARY KEY, payload TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE identity(
        namespace TEXT, external_id TEXT, mbid TEXT NOT NULL, conflicted INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY(namespace, external_id)
      ) WITHOUT ROWID;
      CREATE TABLE claim(
        seq INTEGER PRIMARY KEY, mbid TEXT NOT NULL, namespace TEXT NOT NULL,
        external_id TEXT NOT NULL, payload TEXT NOT NULL
      );
      CREATE TABLE selected(seq INTEGER PRIMARY KEY, recording_id INTEGER NOT NULL);
      CREATE TABLE accepted(namespace TEXT, external_id TEXT, PRIMARY KEY(namespace, external_id)) WITHOUT ROWID;
    `);
    const rejections: Record<string, number> = {};
    const reject = (reason: string) => increment(rejections, reason);
    const inputs = await ingest(work, options, reject);
    options.signal.throwIfAborted();
    await catalog.connect();
    const matched = await joinCatalog(work, catalog, options, isrcs);
    const results = await emitCandidates(
      work,
      catalog,
      options,
      entries,
      reject,
    );
    options.signal.throwIfAborted();
    const confirmed = [...entries.values()]
      .filter((row) => row.confirmed)
      .map((row) => row.entry);
    let manifestSize = 0;
    if (options.approvals && confirmed.length) {
      const manifest = playbackManifestSchema.parse({
        version: 1,
        observedAt: options.approvals.observedAt,
        entries: confirmed,
      });
      const json = JSON.stringify(manifest) + '\n';
      manifestSize = Buffer.byteLength(json);
      if (manifestSize > manifestBytes) throw new Error('MANIFEST_TOO_LARGE');
      await writeFile(join(options.output, 'manifest.json'), json, {
        flag: 'wx',
      });
    }
    const automatic = options.automatic
      ? await publishDirect(work, options.automatic, options)
      : undefined;
    const linesRead = inputs.reduce((sum, input) => sum + input.lines, 0);
    const seconds = (performance.now() - started) / 1000;
    const report = {
      automatic,
      rulesVersion,
      inputs,
      countries: options.countries ?? 'GLOBAL',
      maxLinesPerInput: options.maxLines ?? null,
      linesRead,
      ...matched,
      missingRecordingMbids:
        matched.uniqueRecordingMbids - matched.matchedRecordingMbids,
      structuralClaims: inputs.reduce(
        (sum, input) => sum + input.structuralClaims,
        0,
      ),
      ...results,
      rejected: Object.values(rejections).reduce(
        (sum, count) => sum + count,
        0,
      ),
      rejections,
      confirmed: confirmed.length,
      unmatchedApprovals: [...entries.values()]
        .filter((row) => !row.confirmed)
        .map(({ entry }) => ({
          recordingMbid: entry.recordingMbid,
          platform: entry.platform,
          uri: entry.uri,
        })),
      manifestBytes: manifestSize,
      workDbBytes: (await stat(workPath)).size,
      seconds,
      linesPerSecond: Math.round(linesRead / seconds),
      maxRssKiB: process.resourceUsage().maxRSS,
      sqlQueries: catalog.sqlQueries,
      providerRequests: 0,
    };
    await writeFile(
      join(options.output, 'report.json'),
      JSON.stringify(report, null, 2) + '\n',
      { flag: 'wx' },
    );
    return report;
  } finally {
    work.close();
    await rm(workPath);
  }
}
