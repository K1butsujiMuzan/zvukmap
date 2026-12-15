import { importLockKey } from '../session.js';
import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type PrismaClient } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  areaKinds,
  GeographyImportError,
  readAreaFile,
  type AreaFields,
  type AreaKind,
  type ImportIssue,
  type InputRow,
} from './files.js';

const sourceCode = 'frontend_geo';
const batchSize = 500;
const transactionTimeout = 60_000;

// All writing import commands must use this database-wide namespace (ADR-006).
export { importLockKey };

// Explicit map-to-ISO correspondences in DATA_SOURCES.md §4.7.
const isoCountries = new Map([
  ['RUS', { isoAlpha2: 'RU', isoAlpha3: 'RUS' }],
  ['BLR', { isoAlpha2: 'BY', isoAlpha3: 'BLR' }],
  ['KAZ', { isoAlpha2: 'KZ', isoAlpha3: 'KAZ' }],
  ['DEU', { isoAlpha2: 'DE', isoAlpha3: 'DEU' }],
  ['JPN', { isoAlpha2: 'JP', isoAlpha3: 'JPN' }],
  ['SDS', { isoAlpha2: 'SS', isoAlpha3: 'SSD' }],
]);

// Only parent references use this crosswalk. The atlas and city map IDs stay intact.
const countryMapIds = new Map([['SSD', 'SDS']]);

const reportCountries = ['RUS', 'BLR', 'KAZ'] as const;
type Action = 'created' | 'updated' | 'unchanged';
type Outcome = { input: number; accepted: number; skipped: number } & Record<
  Action,
  number
>;

const areaSelect = {
  id: true,
  mapId: true,
  sourceCode: true,
  countryId: true,
  regionId: true,
  name: true,
  mapRank: true,
  populationRank: true,
  latitude: true,
  longitude: true,
  isoAlpha2: true,
  isoAlpha3: true,
} satisfies Prisma.GeoAreaSelect;
type ExistingArea = Prisma.GeoAreaGetPayload<{ select: typeof areaSelect }>;

type PlannedArea = {
  id?: number;
  mapId: string;
  fields: AreaFields;
  country?: PlannedArea;
  region?: PlannedArea;
  action: Action;
};

function forKinds<T>(create: (kind: AreaKind) => T): Record<AreaKind, T> {
  return {
    COUNTRY: create('COUNTRY'),
    REGION: create('REGION'),
    CITY: create('CITY'),
  };
}

function* batches<T>(items: T[]) {
  for (let offset = 0; offset < items.length; offset += batchSize) {
    yield items.slice(offset, offset + batchSize);
  }
}

async function findExisting(
  tx: Prisma.TransactionClient,
  kind: AreaKind,
  rows: InputRow[],
) {
  const existing = new Map<string, ExistingArea>();
  for (const batch of batches(rows)) {
    const areas = await tx.geoArea.findMany({
      where: { kind, mapId: { in: batch.map(({ mapId }) => mapId) } },
      select: areaSelect,
    });
    for (const area of areas) existing.set(area.mapId, area);
  }
  return existing;
}

async function findIsoConflicts(tx: Prisma.TransactionClient) {
  const codes = [...isoCountries.values()];
  const assigned = await tx.geoArea.findMany({
    where: {
      OR: [
        { isoAlpha2: { in: codes.map(({ isoAlpha2 }) => isoAlpha2) } },
        { isoAlpha3: { in: codes.map(({ isoAlpha3 }) => isoAlpha3) } },
      ],
    },
    select: { mapId: true, isoAlpha2: true, isoAlpha3: true },
  });
  const conflicts = new Set<string>();
  for (const [mapId, { isoAlpha2, isoAlpha3 }] of isoCountries) {
    if (
      assigned.some(
        (area) =>
          area.mapId !== mapId &&
          (area.isoAlpha2 === isoAlpha2 || area.isoAlpha3 === isoAlpha3),
      )
    ) {
      conflicts.add(mapId);
    }
  }
  return conflicts;
}

function planArea(
  kind: AreaKind,
  row: InputRow,
  parents: Record<AreaKind, Map<string, PlannedArea>>,
  existing: ExistingArea | undefined,
  isoConflicts: Set<string>,
): PlannedArea | ImportIssue {
  const { index, mapId, countryCode, regionId } = row;
  const country =
    countryCode === undefined
      ? undefined
      : parents.COUNTRY.get(countryMapIds.get(countryCode) ?? countryCode);
  const region =
    regionId === undefined ? undefined : parents.REGION.get(regionId);
  const issue = { kind, index, mapId, countryCode, regionId };

  if (kind !== 'COUNTRY' && !country)
    return { ...issue, reason: 'unconfirmed_country' };
  if (regionId !== undefined && !region)
    return { ...issue, reason: 'unconfirmed_region' };
  if (
    (region && region.country !== country) ||
    (existing && kind !== 'COUNTRY' && existing.countryId !== country?.id) ||
    (existing &&
      region &&
      existing.regionId !== null &&
      existing.regionId !== region.id)
  ) {
    return { ...issue, reason: 'conflicting_hierarchy' };
  }
  if (existing && existing.sourceCode !== sourceCode) {
    return { ...issue, reason: 'conflicting_source' };
  }

  const fields = { ...row.fields };
  const iso = kind === 'COUNTRY' ? isoCountries.get(mapId) : undefined;
  if (iso) {
    if (
      isoConflicts.has(mapId) ||
      (existing?.isoAlpha2 && existing.isoAlpha2 !== iso.isoAlpha2) ||
      (existing?.isoAlpha3 && existing.isoAlpha3 !== iso.isoAlpha3)
    ) {
      return { ...issue, reason: 'conflicting_iso' };
    }
    Object.assign(fields, iso);
  }

  let action: Action = 'created';
  if (existing) {
    const differs = (Object.keys(fields) as (keyof AreaFields)[]).some(
      (key) => fields[key] !== undefined && existing[key] !== fields[key],
    );
    action =
      differs || (region && existing.regionId === null)
        ? 'updated'
        : 'unchanged';
  }
  return { id: existing?.id, mapId, fields, country, region, action };
}

function savedId(area: PlannedArea): number {
  if (area.id === undefined) throw new Error('Missing persisted geography ID');
  return area.id;
}

async function saveAreas(
  tx: Prisma.TransactionClient,
  areas: Record<AreaKind, Map<string, PlannedArea>>,
  signal?: AbortSignal,
) {
  const observedAt = new Date();
  await tx.dataSource.upsert({
    where: { code: sourceCode },
    create: { code: sourceCode, name: 'Файлы географии Music Map' },
    update: {},
  });

  for (const kind of areaKinds) {
    const rows = [...areas[kind].values()];
    for (const batch of batches(
      rows.filter(({ action }) => action === 'created'),
    )) {
      signal?.throwIfAborted();
      const created = await tx.geoArea.createManyAndReturn({
        data: batch.map(({ mapId, fields, country, region }) => ({
          ...fields,
          kind,
          mapId,
          sourceCode,
          observedAt,
          countryId: country && savedId(country),
          regionId: region && savedId(region),
        })),
        select: { id: true, mapId: true },
      });
      for (const { id, mapId } of created) {
        const area = areas[kind].get(mapId);
        if (!area)
          throw new Error('Unexpected geography ID returned by PostgreSQL');
        area.id = id;
      }
    }
    for (const area of rows.filter(({ action }) => action === 'updated')) {
      signal?.throwIfAborted();
      await tx.geoArea.update({
        where: { id: savedId(area) },
        data: {
          ...area.fields,
          regionId: area.region && savedId(area.region),
          observedAt,
        },
      });
    }
  }
}

@Injectable()
export class GeographyImporter {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaClient) {}

  async run(directory: string, dryRun: boolean, signal?: AbortSignal) {
    const countries = await readAreaFile(directory, 'COUNTRY');
    const regions = await readAreaFile(directory, 'REGION');
    const cities = await readAreaFile(directory, 'CITY');
    const input = { COUNTRY: countries, REGION: regions, CITY: cities };
    signal?.throwIfAborted();

    return this.prisma.$transaction(
      async (tx) => {
        if (dryRun) {
          await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        } else {
          // The adapter pins this transaction to the session taking the lock.
          // The CLI disconnects its private client after the transaction ends.
          const [lock] = await tx.$queryRaw<{ acquired: boolean }[]>`
          SELECT pg_try_advisory_lock(${importLockKey}::bigint) AS acquired
        `;
          if (!lock?.acquired) {
            throw new GeographyImportError(
              'В этой БД уже выполняется пишущий импорт.',
            );
          }
        }

        const areas = forKinds(() => new Map<string, PlannedArea>());
        const counts = forKinds<Outcome>((kind) => ({
          input: input[kind].count,
          accepted: 0,
          created: 0,
          updated: 0,
          unchanged: 0,
          skipped: 0,
        }));
        const issues: ImportIssue[] = [];
        const reasons: Partial<Record<ImportIssue['reason'], number>> = {};
        const missingCountryCodes = new Map<string, number>();
        const coverage = new Map<string, Record<AreaKind, number>>(
          reportCountries.map((id) => [id, forKinds(() => 0)]),
        );
        const isoConflicts = await findIsoConflicts(tx);

        for (const kind of areaKinds) {
          signal?.throwIfAborted();
          const file = input[kind];
          const existing = await findExisting(tx, kind, file.rows);
          const rejected = [...file.issues];
          for (const row of file.rows) {
            const result = planArea(
              kind,
              row,
              areas,
              existing.get(row.mapId),
              isoConflicts,
            );
            if ('reason' in result) {
              rejected.push(result);
              continue;
            }
            areas[kind].set(row.mapId, result);
            counts[kind][result.action]++;
            counts[kind].accepted++;
            const totals = coverage.get(result.country?.mapId ?? result.mapId);
            if (totals) totals[kind]++;
          }
          counts[kind].skipped = rejected.length;
          for (const issue of rejected.sort((a, b) => a.index - b.index)) {
            reasons[issue.reason] = (reasons[issue.reason] ?? 0) + 1;
            if (
              issue.reason === 'unconfirmed_country' &&
              issue.countryCode !== undefined
            ) {
              const code = issue.countryCode;
              missingCountryCodes.set(
                code,
                (missingCountryCodes.get(code) ?? 0) + 1,
              );
            }
            issues.push(issue);
          }
        }

        signal?.throwIfAborted();
        if (!dryRun) await saveAreas(tx, areas, signal);
        signal?.throwIfAborted();

        return {
          sourceCode,
          dryRun,
          counts,
          reasons,
          issues,
          coverage: Object.fromEntries(coverage),
          missingCountryCodes: Object.fromEntries(missingCountryCodes),
        };
      },
      {
        isolationLevel: dryRun
          ? Prisma.TransactionIsolationLevel.RepeatableRead
          : Prisma.TransactionIsolationLevel.Serializable,
        timeout: transactionTimeout,
      },
    );
  }
}
