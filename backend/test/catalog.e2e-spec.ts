import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

type Tx = Prisma.TransactionClient;
const observedAt = new Date('2026-12-15T12:00:00Z');

async function fixture(tx: Tx) {
  const sourceCode = randomUUID();
  await tx.dataSource.create({ data: { code: sourceCode, name: 'E2E' } });
  const provenance = { sourceCode, observedAt };
  const data = { ...provenance, name: 'Same', nameKey: 'same' };
  const person = await tx.artist.create({ data: { ...data, kind: 'PERSON' } });
  const group = await tx.artist.create({ data: { ...data, kind: 'GROUP' } });
  const area = await tx.geoArea.create({
    data: { ...provenance, kind: 'COUNTRY', mapId: sourceCode, name: 'E2E' },
  });
  const run = await tx.importRun.create({
    data: {
      kind: 'BASE_CATALOG',
      state: 'RUNNING',
      params: { limit: 10 },
      rulesVersion: '1',
      startedAt: new Date(1),
      createdAt: new Date(0),
      updatedAt: new Date(2),
    },
  });
  const scope = {
    runId: run.id,
    ordinal: 1,
    scopeKey: 'first',
    state: 'RUNNING',
    sourceCode,
    areaId: area.id,
  };
  await tx.importScope.create({ data: scope });
  return { provenance, data, person, group, area, run, scope };
}

// Each expected error aborts its subtransaction only.
async function rejected(
  tx: Tx,
  sql: Prisma.Sql,
  constraint: string,
  code = '23514',
) {
  await tx.$executeRaw`SAVEPOINT invalid_write`;
  await expect(tx.$executeRaw(sql)).rejects.toMatchObject({
    code: 'P2010',
    meta: {
      driverAdapterError: {
        cause: {
          originalCode: code,
          originalMessage: expect.stringContaining(constraint),
        },
      },
    },
  });
  await tx.$executeRaw`ROLLBACK TO invalid_write`;
  await tx.$executeRaw`RELEASE invalid_write`;
}

describe('Catalog and import schema', () => {
  let db: PrismaClient;
  beforeAll(() => {
    deployTestMigrations();
    db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: getTestDatabaseUrl() }),
    });
  }, 30000);
  afterAll(async () => {
    await db?.$disconnect();
  });

  async function check(
    verify: (tx: Tx, f: Awaited<ReturnType<typeof fixture>>) => Promise<void>,
  ) {
    const rollback = new Error('Rollback test data');
    try {
      await db.$transaction(async (tx) => {
        await verify(tx, await fixture(tx));
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  }

  it('distinguishes namesakes and protects confirmed IDs and aliases', async () => {
    await check(async (tx, { data, person, group, provenance }) => {
      const unknown = await tx.artist.create({ data });
      expect(unknown.kind).toBeNull();
      expect(new Set([person.id, group.id, unknown.id]).size).toBe(3);
      const id = randomUUID();
      await tx.artistExternalId.create({
        data: {
          ...provenance,
          artistId: person.id,
          namespace: 'artist_mbid',
          externalId: id,
          method: 'NATIVE_ID',
          confirmedAt: observedAt,
          evidenceRef: 'id',
        },
      });
      await rejected(
        tx,
        Prisma.sql`UPDATE artist_external_id SET external_id='bad' WHERE artist_id=${person.id}`,
        'artist_external_id_mbid_check',
      );
      await rejected(
        tx,
        Prisma.sql`INSERT INTO artist_external_id (artist_id,source_code,namespace,external_id,method,evidence_ref,confirmed_at,observed_at)
        SELECT ${group.id},source_code,namespace,external_id,method,evidence_ref,confirmed_at,observed_at FROM artist_external_id WHERE artist_id=${person.id}`,
        'artist_external_id_pkey',
        '23505',
      );
      await tx.artistAlias.create({
        data: {
          ...provenance,
          artistId: person.id,
          alias: 'Alias',
          nameKey: 'alias',
        },
      });
      await rejected(
        tx,
        Prisma.sql`INSERT INTO artist_alias SELECT * FROM artist_alias WHERE artist_id=${person.id}`,
        'artist_alias_pkey',
        '23505',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE artist SET kind='UNKNOWN' WHERE id=${person.id}`,
        'artist_kind_check',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE artist SET active_from_year=2001,active_to_year=2000 WHERE id=${person.id}`,
        'artist_years_check',
      );
    });
  });

  it('keeps multiple territories and kinds with unique evidence', async () => {
    await check(async (tx, { provenance, person, area }) => {
      const city = await tx.geoArea.create({
        data: {
          ...provenance,
          name: 'City',
          mapId: randomUUID(),
          countryId: area.id,
          kind: 'CITY',
        },
      });
      const link = { ...provenance, artistId: person.id, evidenceRef: 'field' };
      const result = await tx.artistGeo.createMany({
        data: [
          {
            ...link,
            areaId: area.id,
            kind: 'ASSOCIATED_AREA',
            evidenceKey: 'area',
          },
          {
            ...link,
            areaId: city.id,
            kind: 'BIRTH',
            evidenceKey: 'begin-area',
          },
        ],
      });
      expect(result.count).toBe(2);
      await rejected(
        tx,
        Prisma.sql`UPDATE artist_geo SET kind='TOUR' WHERE artist_id=${person.id}`,
        'artist_geo_kind_check',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE artist_geo SET evidence_key='area' WHERE artist_id=${person.id}`,
        'artist_geo_pkey',
        '23505',
      );
    });
  });

  it('requires a mapped term from the same source', async () => {
    await check(async (tx, { person, provenance }) => {
      const genre = await tx.genre.create({
        data: { ...provenance, code: randomUUID(), name: 'Genre' },
      });
      const term = { ...provenance, termKey: 'term' };
      await tx.genreTerm.create({
        data: { ...term, label: 'Original', genreId: genre.id },
      });
      const link = await tx.artistGenre.create({
        data: { ...term, artistId: person.id },
        include: { term: { include: { genre: true } } },
      });
      expect(link.term.genre.id).toBe(genre.id);
      await rejected(
        tx,
        Prisma.sql`UPDATE artist_genre SET source_code='other' WHERE artist_id=${person.id}`,
        'artist_genre_source_code_term_key_fkey',
        '23503',
      );
      await rejected(
        tx,
        Prisma.sql`INSERT INTO artist_genre SELECT * FROM artist_genre WHERE artist_id=${person.id}`,
        'artist_genre_pkey',
        '23505',
      );
    });
  });

  it('checks run inputs, scope keys, coverage and issue lifecycle', async () => {
    await check(async (tx, { run, scope }) => {
      const id = run.id;
      await rejected(
        tx,
        Prisma.sql`UPDATE import_run SET params='{}' WHERE id=${id}`,
        'import_run_inputs_immutable',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE import_run SET rules_version='2' WHERE id=${id}`,
        'import_run_inputs_immutable',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE import_run SET state='DONE' WHERE id=${id}`,
        'import_run_state_check',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE import_run SET state='COMPLETED' WHERE id=${id}`,
        'import_run_times_check',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE import_scope SET state='DONE' WHERE run_id=${id}`,
        'import_scope_state_check',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE import_scope SET ordinal=0 WHERE run_id=${id}`,
        'import_scope_ordinal_check',
      );
      await rejected(
        tx,
        Prisma.sql`INSERT INTO import_scope(run_id,ordinal,scope_key,source_code,state) VALUES (${id},2,'first',${scope.sourceCode},'PENDING')`,
        'import_scope_run_id_scope_key_key',
        '23505',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE import_scope SET cursor='[]' WHERE run_id=${id}`,
        'import_scope_cursor_check',
      );
      for (const json of [
        '[]',
        '{"processed":-1}',
        '{"processed":0.1}',
        '{"processed":"1"}',
      ]) {
        await rejected(
          tx,
          Prisma.sql`UPDATE import_scope SET counters=${json}::jsonb WHERE run_id=${id}`,
          'import_scope_counters_check',
        );
      }
      await rejected(
        tx,
        Prisma.sql`UPDATE import_scope SET coverage_key='v1',coverage_verified_at=now() WHERE run_id=${id}`,
        'import_scope_coverage_check',
      );
      await tx.importScope.update({
        where: { runId_ordinal: { runId: id, ordinal: 1 } },
        data: {
          state: 'COMPLETED',
          coverageKey: 'v1',
          coverageVerifiedAt: observedAt,
        },
      });
      const issue = await tx.importIssue.create({
        data: {
          runId: id,
          scopeOrdinal: 1,
          itemKey: 'item',
          stage: 'match',
          code: 'ambiguous',
          details: {},
          firstSeenAt: observedAt,
          lastSeenAt: observedAt,
        },
      });
      expect(issue.state).toBe('OPEN');
      await rejected(
        tx,
        Prisma.sql`UPDATE import_issue SET state='RESOLVED' WHERE run_id=${id}`,
        'import_issue_state_check',
      );
      await rejected(
        tx,
        Prisma.sql`UPDATE import_issue SET scope_ordinal=2 WHERE run_id=${id}`,
        'import_issue_run_id_scope_ordinal_fkey',
        '23503',
      );
      await rejected(
        tx,
        Prisma.sql`INSERT INTO import_issue SELECT * FROM import_issue WHERE run_id=${id}`,
        'import_issue_pkey',
        '23505',
      );
    });
  });

  it('restores the previous cursor, counters and catalog after a failed page', async () => {
    await check(async (tx, { scope, data }) => {
      const where = { runId_ordinal: { runId: scope.runId, ordinal: 1 } };
      const previous = await tx.importScope.update({
        where,
        data: { cursor: { offset: 1 }, counters: { processed: 1 } },
      });
      await tx.$executeRaw`SAVEPOINT page`;
      const artist = await tx.artist.create({ data });
      await tx.importScope.update({
        where,
        data: { cursor: { offset: 2 }, counters: { processed: 2 } },
      });
      await tx.importIssue.create({
        data: {
          runId: scope.runId,
          scopeOrdinal: 1,
          itemKey: 'page',
          stage: 'match',
          code: 'missing',
          details: {},
          firstSeenAt: observedAt,
          lastSeenAt: observedAt,
        },
      });
      await expect(
        tx.$executeRaw`UPDATE import_scope SET ordinal=0 WHERE run_id=${scope.runId}`,
      ).rejects.toMatchObject({ code: 'P2010' });
      await tx.$executeRaw`ROLLBACK TO page`;
      expect(await tx.importScope.findUnique({ where })).toEqual(previous);
      expect(
        await tx.artist.findUnique({ where: { id: artist.id } }),
      ).toBeNull();
      expect(
        await tx.importIssue.count({ where: { runId: scope.runId } }),
      ).toBe(0);
    });
  });
});
