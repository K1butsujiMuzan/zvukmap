import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { withWriter, type Tx } from '../session.js';
import {
  candidates,
  conflicts,
  Links,
  namespace,
  scanDump,
  validQid,
  type Candidate,
  type Options,
} from './identity.js';
import type { Photo } from './commons.js';
import { Wikimedia } from './wikimedia.js';

type Match = Candidate & { qid: string; proof: string; image?: Photo };
export type Provider = Pick<
  Wikimedia,
  'entities' | 'lookup' | 'photos' | 'requests'
>;
export async function runPhotos(url: string, options: Options, api: Provider) {
  const links = new Links();
  const { ids, scanned, invalid } = await scanDump(options, links);
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });
  try {
    return await processBatch(
      db,
      await candidates(db, options, ids),
      links,
      api,
      options.apply,
      async (persist) => {
        if (options.apply) await withWriter(url, (write) => write(persist));
        else
          await db.$transaction(async (tx) => {
            await tx.$executeRaw`SET TRANSACTION READ ONLY`;
            await persist(tx);
          });
      },
      scanned,
      invalid,
    );
  } finally {
    await db.$disconnect();
  }
}

export async function processBatch(
  db: Tx,
  rows: Candidate[],
  links: Links,
  api: Provider,
  apply: boolean,
  finish: (
    persist: (tx: Tx) => Promise<void>,
    report: { images: number; errors: string[]; skips: Record<string, number> },
  ) => Promise<void>,
  scanned = 0,
  invalid = 0,
) {
  const skips: Record<string, number> = {},
    licenses: Record<string, number> = {};
  const examples: { mbid: string; reason: string }[] = [];
  const errors: string[] = [];
  const report = {
    apply,
    scanned,
    invalid,
    candidates: 0,
    countries: {} as Record<string, number>,
    direct: 0,
    stored: 0,
    p434: 0,
    matched: 0,
    withP18: 0,
    newQids: 0,
    images: 0,
    licenses,
    skips,
    examples,
    errors,
    requests: api.requests,
  };
  const skip = (r: Candidate, reason: string) => {
    skips[reason] = (skips[reason] ?? 0) + 1;
    if (examples.length < 20) examples.push({ mbid: r.mbid, reason });
  };
  const failure = (stage: string, e: unknown) => {
    const reason =
      e instanceof Error && /^[A-Z_0-9]+$/.test(e.message)
        ? e.message
        : 'INVALID_RESPONSE';
    errors.push(stage + '_' + reason);
  };

  report.candidates = rows.length;
  const proofs = new Map<string, string>();
  for (const row of rows) {
    const country = row.country ?? 'unknown';
    report.countries[country] = (report.countries[country] ?? 0) + 1;
    if (links.forward.has(row.mbid)) {
      report.direct++;
      proofs.set(row.mbid, 'musicbrainz:artist/' + row.mbid + '#wikidata');
    }
    if (row.stored) {
      report.stored++;
      links.add(row.mbid, row.stored);
      proofs.set(row.mbid, 'stored');
    }
  }
  const checked = new Set(
    rows.filter((r) => links.forward.has(r.mbid)).map((r) => r.mbid),
  );
  const unknown = rows.filter((r) => !checked.has(r.mbid));
  for (let i = 0; i < unknown.length; i += 50) {
    const batch = unknown.slice(i, i + 50);
    try {
      for (const { mbid, qid } of await api.lookup(batch.map((r) => r.mbid))) {
        if (!batch.some((r) => r.mbid === mbid)) continue;
        report.p434++;
        links.add(mbid, qid);
        if (!proofs.has(mbid))
          proofs.set(mbid, 'https://www.wikidata.org/wiki/' + qid + '#P434');
      }
      for (const row of batch) checked.add(row.mbid);
    } catch (e) {
      failure('P434', e);
      break;
    }
  }
  const pending: Match[] = [];
  for (const row of rows) {
    if (!checked.has(row.mbid)) {
      skip(row, 'lookup_failed');
      continue;
    }
    const qid = links.resolve(row.mbid);
    if (!validQid.test(qid)) {
      skip(row, qid);
      continue;
    }
    pending.push({ ...row, qid, proof: proofs.get(row.mbid)! });
  }
  const rejected = await conflicts(db, pending);
  const approved: Match[] = [];
  const names = new Map<string, { name: string; preferred: boolean }[]>();
  const active = pending.filter((r) => {
    if (!rejected.has(r.artistId)) return true;
    skip(r, 'stored_conflict');
    return false;
  });
  for (let i = 0; i < active.length; i += 50) {
    const batch = active.slice(i, i + 50);
    try {
      const entities = await api.entities(
        batch.map((r) => r.qid),
        new Set(
          batch.filter((r) => !r.proof.endsWith('#P434')).map((r) => r.qid),
        ),
      );
      for (const r of batch) {
        const entity = entities.get(r.qid);
        if (!entity) {
          skip(r, 'missing_entity');
          continue;
        }
        if (
          entity.mbids.some((id) => id !== r.mbid) ||
          (!entity.mbids.length && r.proof.endsWith('#P434'))
        ) {
          skip(r, 'p434_conflict');
          for (const id of entity.mbids) links.add(id, r.qid);
          continue;
        }
        approved.push(r);
        if (entity.images.length) {
          report.withP18++;
          names.set(r.qid, entity.images);
        } else skip(r, 'no_eligible_p18');
      }
    } catch (e) {
      failure('ENTITIES', e);
      for (const r of active.slice(i)) skip(r, 'entity_failed');
      break;
    }
  }
  const matches = approved.filter((r) => {
    if (links.resolve(r.mbid) === r.qid) return true;
    skip(r, 'reverse_conflict');
    return false;
  });
  report.matched = matches.length;
  const illustrated = matches.filter((r) => names.has(r.qid));
  for (let i = 0; i < illustrated.length; i += 20) {
    const batch = illustrated.slice(i, i + 20);
    try {
      const files = [
        ...new Set(batch.flatMap((r) => names.get(r.qid)!.map((n) => n.name))),
      ];
      const photos = await api.photos(files);
      for (const r of batch) {
        let reason = 'missing_file',
          best = -1;
        for (const { name, preferred } of names.get(r.qid)!) {
          const entry = photos.get(name);
          if (!entry) continue;
          if (!entry.data) {
            reason = entry.reason;
            continue;
          }
          const score =
            (preferred ? 2 : 0) + Math.min(entry.pixels, 12000000) / 12000000;
          if (score > best) {
            best = score;
            r.image = entry.data;
          }
        }
        if (!r.image) skip(r, reason);
      }
    } catch (e) {
      failure('COMMONS', e);
      for (const r of illustrated.slice(i)) skip(r, 'commons_failed');
      break;
    }
  }
  async function persist(tx: Tx) {
    if (!matches.length) return;
    const bad = await conflicts(tx, matches);
    const artistId = { in: matches.map((r) => r.artistId) };
    const existing = await tx.artistExternalId.findMany({
      where: { namespace, artistId },
      select: { artistId: true },
    });
    const images = await tx.artistResource.findMany({
      where: { kind: 'IMAGE', artistId },
      select: { artistId: true },
    });
    const observedAt = new Date();
    const valid = matches.filter((r) => {
      if (!bad.has(r.artistId)) return true;
      skip(r, 'stored_conflict');
      return false;
    });
    const identities = valid
      .filter((r) => !existing.some((e) => e.artistId === r.artistId))
      .map((r) => ({
        artistId: r.artistId,
        namespace,
        sourceCode: 'wikidata',
        externalId: r.qid,
        method: 'EXPLICIT_LINK',
        evidenceRef: r.proof,
        observedAt,
        confirmedAt: observedAt,
      }));
    const resources = valid.flatMap((r) => {
      if (!r.image) return [];
      if (images.some((e) => e.artistId === r.artistId)) {
        skip(r, 'existing_image');
        return [];
      }
      const name = r.image.licenseName;
      licenses[name] = (licenses[name] ?? 0) + 1;
      return [
        {
          ...r.image,
          kind: 'IMAGE',
          artistId: r.artistId,
          sourceCode: 'wikimedia_commons',
          observedAt,
        },
      ];
    });
    report.newQids = identities.length;
    report.images = resources.length;
    if (!apply || (!identities.length && !resources.length)) return;
    await tx.dataSource.createMany({
      data: [
        {
          code: 'wikidata',
          name: 'Wikidata',
          homeUrl: 'https://www.wikidata.org/',
        },
        {
          code: 'wikimedia_commons',
          name: 'Wikimedia Commons',
          homeUrl: 'https://commons.wikimedia.org/',
        },
      ],
      skipDuplicates: true,
    });
    if (identities.length)
      await tx.artistExternalId.createMany({ data: identities });
    if (resources.length)
      await tx.artistResource.createMany({ data: resources });
  }
  await finish(persist, report);
  return report;
}
