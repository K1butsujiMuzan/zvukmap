import type { Tx } from '../session.js';
import { sourceCode } from './catalog.js';
import { checkpoint } from './run.js';
import type { Row } from './facts.js';

export const supplementary = 'musicbrainz_genres_by_nc_sa_3';
export const initial = {
  processed: 0,
  filtered: 0,
  invalid: 0,
  missing: 0,
  matched: 0,
  withLinks: 0,
  withGenres: 0,
  withMembership: 0,
  linksInserted: 0,
  genresInserted: 0,
  membersInserted: 0,
  unresolvedMembers: 0,
  issues: 0,
};

async function ensureTerms(
  tx: Tx,
  terms: Map<string, string>,
  observedAt: Date,
) {
  const codes = [...terms.keys()].map((key) => 'mb:' + key);
  await tx.genre.createMany({
    data: [...terms].map(([key, name]) => ({
      code: 'mb:' + key,
      name,
      sourceCode,
      observedAt,
    })),
    skipDuplicates: true,
  });
  const genres = await tx.genre.findMany({
    where: { code: { in: codes }, sourceCode },
  });
  if (genres.length !== terms.size) throw new Error('GENRE_CONFLICT');
  const data = genres.map((g) => {
    const termKey = g.code.slice(3);
    const label = terms.get(termKey);
    if (!label || label !== g.name) throw new Error('GENRE_CONFLICT');
    return {
      termKey,
      label,
      genreId: g.id,
      sourceCode: supplementary,
      observedAt,
    };
  });
  await tx.genreTerm.createMany({ data, skipDuplicates: true });
  const saved = await tx.genreTerm.findMany({
    where: { sourceCode: supplementary, termKey: { in: [...terms.keys()] } },
  });
  const expected = new Map(data.map((t) => [t.termKey, t]));
  if (
    saved.length !== data.length ||
    saved.some(
      (t) =>
        expected.get(t.termKey)?.genreId !== t.genreId ||
        terms.get(t.termKey) !== t.label,
    )
  )
    throw new Error('TERM_CONFLICT');
}

export async function saveFacts(
  tx: Tx,
  runId: number,
  previous: typeof initial,
  rows: Row[],
  observedAt: Date,
) {
  const c = { ...previous };
  const ids = new Set<string>();
  for (const row of rows)
    if (typeof row !== 'string') {
      ids.add(row.id);
      for (const m of row.members) ids.add(m.other);
    }
  const artists = await tx.artistExternalId.findMany({
    where: {
      sourceCode,
      namespace: 'artist_mbid',
      externalId: { in: [...ids] },
    },
    select: { externalId: true, artist: { select: { id: true, kind: true } } },
  });
  const local = new Map(artists.map((a) => [a.externalId, a.artist]));
  const terms = new Map<string, string>();
  const links = [],
    genres = [],
    members = [];
  const issues: {
    runId: number;
    scopeOrdinal: number;
    itemKey: string;
    stage: string;
    code: string;
    details: { mbid: string | null; other?: string };
    firstSeenAt: Date;
    lastSeenAt: Date;
  }[] = [];
  const now = new Date();
  function issue(code: string, mbid: string | null, other?: string) {
    issues.push({
      runId,
      scopeOrdinal: 1,
      itemKey: String(c.processed) + (other ? ':' + other : ''),
      stage: 'ENRICHMENT',
      code,
      details: { mbid, ...(other ? { other } : {}) },
      firstSeenAt: now,
      lastSeenAt: now,
    });
  }
  for (const row of rows) {
    c.processed++;
    if (row === 'filtered') {
      c.filtered++;
      continue;
    }
    if (typeof row === 'string') {
      c.invalid++;
      issue(row, null);
      continue;
    }
    const artist = local.get(row.id);
    if (!artist) {
      c.missing++;
      issue('NOT_LOCAL', row.id);
      continue;
    }
    c.matched++;
    for (const code of row.issues) issue(code, row.id);
    if (row.links.length) c.withLinks++;
    if (row.genres.size) c.withGenres++;
    for (const link of row.links)
      links.push({
        ...link,
        artistId: artist.id,
        sourceCode,
        observedAt,
        rightsRef: 'https://creativecommons.org/publicdomain/zero/1.0/',
      });
    for (const [termKey, name] of row.genres) {
      terms.set(termKey, name);
      genres.push({
        artistId: artist.id,
        termKey,
        sourceCode: supplementary,
        observedAt,
      });
    }
    const before = members.length;
    const unresolved = new Set<string>();
    for (const m of row.members) {
      const other = local.get(m.other);
      const group = m.forward ? other : artist;
      const person = m.forward ? artist : other;
      if (
        group?.kind === 'GROUP' &&
        person?.kind === 'PERSON' &&
        group.id !== person.id
      ) {
        members.push({
          groupId: group.id,
          memberId: person.id,
          sourceCode,
          observedAt,
        });
      } else if (!unresolved.has(m.other)) {
        unresolved.add(m.other);
        c.unresolvedMembers++;
        issue(
          other ? 'MEMBER_TYPE_CONFLICT' : 'MEMBER_NOT_LOCAL',
          row.id,
          m.other,
        );
      }
    }
    if (members.length > before) c.withMembership++;
  }
  if (links.length)
    c.linksInserted += (
      await tx.artistResource.createMany({ data: links, skipDuplicates: true })
    ).count;
  if (members.length)
    c.membersInserted += (
      await tx.artistMember.createMany({ data: members, skipDuplicates: true })
    ).count;
  if (genres.length) {
    await ensureTerms(tx, terms, observedAt);
    c.genresInserted += (
      await tx.artistGenre.createMany({ data: genres, skipDuplicates: true })
    ).count;
  }
  if (issues.length)
    c.issues += (await tx.importIssue.createMany({ data: issues })).count;
  await checkpoint(tx, runId, c, 'RUNNING', null);
  return c;
}
