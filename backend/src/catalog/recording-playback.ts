import type { Prisma } from '../generated/prisma/client.js';
import type { Playback } from './artist-music.dto.js';
import { normalizePlayback, playbackPlatforms } from './playback-policy.js';

export async function loadPlayback(
  tx: Prisma.TransactionClient,
  recordingIds: number[],
  now = new Date(),
) {
  const result = new Map<number, Playback[]>();
  if (!recordingIds.length) return result;
  const rows = await tx.recordingPlayback.findMany({
    where: {
      recordingId: { in: [...new Set(recordingIds)] },
      platform: { in: [...playbackPlatforms] },
      OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    },
    select: {
      recordingId: true,
      platform: true,
      kind: true,
      uri: true,
      expiresAt: true,
      rightsRef: true,
      sourceCode: true,
      observedAt: true,
    },
    orderBy: [
      { recordingId: 'asc' },
      { platform: 'asc' },
      { kind: 'asc' },
      { observedAt: 'desc' },
      { uri: 'asc' },
      { sourceCode: 'asc' },
    ],
  });
  const candidates = rows.flatMap((row) => {
    const option = normalizePlayback(row.platform, row.kind, row.uri);
    if (!option || (option.kind !== 'EXTERNAL_LINK' && !row.rightsRef?.trim()))
      return [];
    return [{ row, option }];
  });
  if (!candidates.length) return result;

  const proofKey = (
    recordingId: number,
    sourceCode: string,
    namespace: string,
    externalId: string,
  ) => JSON.stringify([recordingId, sourceCode, namespace, externalId]);
  const evidence = await tx.recordingExternalId.findMany({
    where: {
      recordingId: {
        in: [...new Set(candidates.map(({ row }) => row.recordingId))],
      },
      sourceCode: {
        in: [...new Set(candidates.map(({ row }) => row.sourceCode))],
      },
      namespace: {
        in: [...new Set(candidates.map(({ option }) => option.namespace))],
      },
    },
    select: {
      recordingId: true,
      sourceCode: true,
      namespace: true,
      externalId: true,
    },
  });
  const confirmed = new Set(
    evidence.map(({ recordingId, sourceCode, namespace, externalId }) =>
      proofKey(recordingId, sourceCode, namespace, externalId),
    ),
  );
  const seen = new Set<string>();
  for (const { row, option } of candidates) {
    const { recordingId, sourceCode, platform, expiresAt } = row;
    if (
      !confirmed.has(
        proofKey(recordingId, sourceCode, option.namespace, option.id),
      )
    )
      continue;
    const key = JSON.stringify([recordingId, platform, option.kind, option.id]);
    if (seen.has(key)) continue;
    seen.add(key);
    const options = result.get(recordingId) ?? [];
    options.push({
      platform,
      sourceCode,
      kind: option.kind,
      uri: option.uri,
      expiresAt: expiresAt?.toISOString() ?? null,
    });
    result.set(recordingId, options);
  }
  return result;
}
