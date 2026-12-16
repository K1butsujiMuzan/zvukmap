import { z } from 'zod';
import { playbackKinds } from '../catalog/artist-music.dto.js';
import {
  normalizePlayback,
  playbackPlatforms,
} from '../catalog/playback-policy.js';
import type { Tx } from './session.js';

import type { Claim } from './musicbrainz/playback-source.js';
import { withWriter } from './session.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
type DirectLink = { recordingId: number; origin: Claim['origin'] };
const evidence = z
  .url({ protocol: /^https$/u })
  .max(2048)
  .refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password;
  });
const mbid = z.uuid().transform((value) => value.toLowerCase());
const entrySchema = z.strictObject({
  recordingMbid: mbid,
  artistMbids: z.array(mbid).min(1).max(16),
  isrc: z
    .string()
    .regex(/^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/u)
    .optional(),
  platform: z.enum(playbackPlatforms),
  kind: z.enum(playbackKinds),
  uri: z.string().max(2048),
  evidence: z.array(evidence).min(1).max(4),
  note: z.string().trim().min(1).max(500),
  rightsRef: evidence.optional(),
  expiresAt: z.iso.datetime().optional(),
  action: z.enum(['publish', 'revoke']).default('publish'),
});

export const playbackManifestSchema = z.strictObject({
  version: z.literal(1),
  observedAt: z.iso.datetime(),
  entries: z.array(entrySchema).min(1).max(100),
});

type Manifest = z.output<typeof playbackManifestSchema>;
type Entry = Manifest['entries'][number];
type Target = NonNullable<ReturnType<typeof normalizePlayback>>;
type Outcome =
  'ready' | 'published' | 'revoked' | 'unchanged' | 'conflict' | 'skipped';

async function localRecording(tx: Tx, entry: Entry) {
  const match = await tx.recordingExternalId.findUnique({
    where: {
      sourceCode_namespace_externalId: {
        sourceCode: 'musicbrainz',
        namespace: 'recording_mbid',
        externalId: entry.recordingMbid,
      },
    },
    select: { recordingId: true },
  });
  if (!match) return { reason: 'RECORDING_NOT_FOUND' } as const;
  const recordingId = match.recordingId;
  const credits = await tx.artistExternalId.findMany({
    where: {
      sourceCode: 'musicbrainz',
      namespace: 'artist_mbid',
      externalId: { in: entry.artistMbids },
      artist: { recordingArtists: { some: { recordingId } } },
    },
    select: { externalId: true },
  });
  if (credits.length !== new Set(entry.artistMbids).size)
    return { reason: 'CREDIT_MISMATCH' } as const;
  if (
    entry.isrc &&
    !(await tx.recordingIsrc.findFirst({
      where: { recordingId, isrc: entry.isrc },
      select: { recordingId: true },
    }))
  )
    return { reason: 'ISRC_MISMATCH' } as const;
  return { recordingId } as const;
}

async function applyEntry(
  tx: Tx,
  entry: Entry,
  option: Target,
  observedAt: Date,
  write: boolean,
  direct?: DirectLink,
): Promise<{ outcome: Outcome; reason?: string; recordingId?: number }> {
  const match = await localRecording(tx, entry);
  if (match.reason)
    return {
      outcome: match.reason === 'RECORDING_NOT_FOUND' ? 'skipped' : 'conflict',
      reason: match.reason,
    };
  const { recordingId } = match;
  const sourceCode = direct ? 'musicbrainz-playback' : 'playback-manifest';
  if (direct) {
    if (
      entry.kind !== 'EXTERNAL_LINK' ||
      entry.action !== 'publish' ||
      recordingId !== direct.recordingId
    )
      return { outcome: 'conflict', reason: 'TARGET_CHANGED', recordingId };
    const [credits] = await tx.$queryRaw<
      { ids: (string | null)[] }[]
    >`SELECT ARRAY(
      SELECT DISTINCT a.external_id FROM recording_artist c LEFT JOIN artist_external_id a
      ON a.artist_id=c.artist_id AND a.source_code='musicbrainz' AND a.namespace='artist_mbid'
      WHERE c.recording_id=${recordingId} ORDER BY a.external_id LIMIT 17
    ) AS ids`;
    if (credits.ids.join() !== [...entry.artistMbids].sort().join())
      return { outcome: 'conflict', reason: 'CREDIT_MISMATCH', recordingId };
    const foreign = await tx.$queryRaw<
      { recording_id: number }[]
    >`SELECT owner.recording_id FROM data_source s CROSS JOIN LATERAL (
      SELECT recording_id FROM recording_external_id WHERE source_code=s.code
      AND namespace=${option.namespace} AND external_id=${option.id} LIMIT 1
    ) owner WHERE owner.recording_id <> ${recordingId} LIMIT 1`;
    if (foreign.length)
      return { outcome: 'conflict', reason: 'EXTERNAL_ID_OWNED', recordingId };
  }
  const identity = {
    sourceCode,
    namespace: option.namespace,
    externalId: option.id,
  };
  const existingId = await tx.recordingExternalId.findUnique({
    where: { sourceCode_namespace_externalId: identity },
    select: { recordingId: true },
  });
  if (existingId && existingId.recordingId !== recordingId)
    return { outcome: 'conflict', reason: 'EXTERNAL_ID_OWNED', recordingId };

  const key = { recordingId, platform: entry.platform, kind: entry.kind };
  const rows = await tx.recordingPlayback.findMany({ where: key });
  if (direct) {
    // Preserve manual decisions, including revocations and regional URL variants.
    const same = rows.filter(
      (row) =>
        normalizePlayback(row.platform, row.kind, row.uri)?.id === option.id,
    );
    if (same.length)
      return same.some((row) => !row.expiresAt || row.expiresAt > new Date())
        ? { outcome: 'unchanged', recordingId }
        : { outcome: 'conflict', reason: 'PREVIOUSLY_EXPIRED', recordingId };
  }
  const equivalent = rows.filter(
    (row) =>
      normalizePlayback(row.platform, row.kind, row.uri)?.id === option.id &&
      (entry.action === 'revoke' || row.sourceCode === sourceCode),
  );
  const current = equivalent.find(
    (row) => row.uri === option.uri && row.sourceCode === sourceCode,
  );
  const expiresAt =
    entry.action === 'revoke'
      ? observedAt
      : entry.expiresAt
        ? new Date(entry.expiresAt)
        : null;
  const rightsRef = entry.rightsRef ?? null;
  if (equivalent.some((row) => row.observedAt > observedAt))
    return { outcome: 'conflict', reason: 'STALE_OBSERVATION', recordingId };
  const superseded = equivalent.filter(
    (row) =>
      row !== current && (row.expiresAt === null || row.expiresAt > observedAt),
  );
  if (current?.observedAt.getTime() === observedAt.getTime()) {
    if (
      existingId &&
      current.expiresAt?.getTime() === expiresAt?.getTime() &&
      current.rightsRef === rightsRef &&
      !superseded.length
    )
      return { outcome: 'unchanged', recordingId };
    return {
      outcome: 'conflict',
      reason: 'OBSERVATION_COLLISION',
      recordingId,
    };
  }
  if (!write) return { outcome: 'ready', recordingId };

  await tx.dataSource.upsert({
    where: { code: sourceCode },
    create: {
      code: sourceCode,
      name: direct ? 'MusicBrainz direct recording URLs' : 'Playback manifest',
    },
    update: {},
  });
  if (!existingId) {
    await tx.recordingExternalId.create({
      data: {
        ...identity,
        recordingId,
        method: direct ? 'EXPLICIT_LINK' : 'REVIEWED',
        evidenceRef: JSON.stringify({
          origin: direct?.origin,
          links: entry.evidence,
          note: entry.note,
        }),
        confirmedAt: observedAt,
        observedAt,
      },
    });
  }
  for (const row of superseded) {
    await tx.recordingPlayback.update({
      where: {
        recordingId_platform_kind_uri_sourceCode: {
          ...key,
          uri: row.uri,
          sourceCode: row.sourceCode,
        },
      },
      data: { expiresAt: observedAt, observedAt },
    });
  }
  const playbackKey = { ...key, uri: option.uri, sourceCode };
  await tx.recordingPlayback.upsert({
    where: { recordingId_platform_kind_uri_sourceCode: playbackKey },
    create: { ...playbackKey, observedAt, expiresAt, rightsRef },
    update: { observedAt, expiresAt, rightsRef },
  });
  return {
    outcome: entry.action === 'revoke' ? 'revoked' : 'published',
    recordingId,
  };
}

export async function processPlaybackManifest(
  tx: Tx,
  manifest: Manifest,
  write: boolean,
  directLinks?: DirectLink[],
) {
  if (directLinks && directLinks.length !== manifest.entries.length)
    throw new Error('INVALID_PROVENANCE');
  const observedAt = new Date(manifest.observedAt);
  if (observedAt > new Date()) throw new Error('OBSERVATION_IN_FUTURE');
  const entries = manifest.entries.map((entry) => ({
    entry,
    option: normalizePlayback(entry.platform, entry.kind, entry.uri),
  }));
  const owners = new Map<string, Set<string>>();
  const actions = new Map<string, number>();
  for (const { entry, option } of entries) {
    if (!option) continue;
    const identity = `${option.namespace}:${option.id}`;
    const ids = owners.get(identity) ?? new Set<string>();
    ids.add(entry.recordingMbid);
    owners.set(identity, ids);
    const key = `${identity}:${entry.kind}`;
    actions.set(key, (actions.get(key) ?? 0) + 1);
  }
  const totals: Record<Outcome, number> = {
    ready: 0,
    published: 0,
    revoked: 0,
    unchanged: 0,
    conflict: 0,
    skipped: 0,
  };
  const results = [];
  for (const [index, { entry, option }] of entries.entries()) {
    let result: Awaited<ReturnType<typeof applyEntry>>;
    if (!option) {
      result = { outcome: 'skipped', reason: 'UNSUPPORTED_URL' };
    } else if (entry.kind !== 'EXTERNAL_LINK' && !entry.rightsRef) {
      result = { outcome: 'skipped', reason: 'RIGHTS_REQUIRED' };
    } else if (
      entry.action === 'publish' &&
      entry.expiresAt &&
      new Date(entry.expiresAt) <= new Date()
    ) {
      result = { outcome: 'skipped', reason: 'EXPIRED' };
    } else if (
      (owners.get(`${option.namespace}:${option.id}`)?.size ?? 0) > 1 ||
      (actions.get(`${option.namespace}:${option.id}:${entry.kind}`) ?? 0) > 1
    ) {
      result = { outcome: 'conflict', reason: 'DUPLICATE_MANIFEST_TARGET' };
    } else {
      result = await applyEntry(
        tx,
        entry,
        option,
        observedAt,
        write,
        directLinks?.[index],
      );
    }
    totals[result.outcome]++;
    results.push({
      row: index + 1,
      recordingMbid: entry.recordingMbid,
      platform: entry.platform,
      ...result,
    });
  }
  return { mode: write ? 'apply' : 'dry-run', totals, entries: results };
}

export async function runPlaybackManifest(
  connectionString: string,
  manifest: Manifest,
  apply: boolean,
  directLinks?: DirectLink[],
) {
  if (apply) {
    return withWriter(connectionString, (write) =>
      write((tx) => processPlaybackManifest(tx, manifest, true, directLinks)),
    );
  }
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    return await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        return processPlaybackManifest(tx, manifest, false, directLinks);
      },
      { isolationLevel: 'RepeatableRead', timeout: 60_000 },
    );
  } finally {
    await db.$disconnect();
  }
}
