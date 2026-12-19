import { randomUUID } from 'node:crypto';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { Client } from 'pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import {
  GeographyImporter,
  importLockKey,
} from '../src/importer/geography/importer.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

function fixture() {
  const prefix = `e2e-import-${randomUUID()}-`;
  const countryId = `${prefix}country`;
  const otherCountry = `${prefix}other`;
  const regionId = `${prefix}region`;
  const cityId = `${prefix}001`;
  const country = {
    id: countryId,
    properties: { name: ' E2E Country ', rank: 0, label: [10, 20] },
  };
  const region = {
    id: regionId,
    properties: { name: 'Region', countryCode: countryId, label: [20, 30] },
  };
  const city = {
    id: cityId,
    name: 'City',
    countryCode: countryId,
    regionId,
    coordinates: [0, -21.4],
    rank: 0,
    populationRank: 14,
  };
  return {
    prefix,
    countryId,
    otherCountry,
    regionId,
    cityId,
    country,
    region,
    city,
  };
}

describe('Geography import (e2e)', () => {
  const files = ['atlas.json', 'regions.json', 'cities.json'];
  let directory: string;
  let databaseUrl: string;
  let reader: PrismaClient;

  beforeAll(async () => {
    deployTestMigrations();
    databaseUrl = getTestDatabaseUrl();
    reader = new PrismaClient({ adapter: new PrismaPg(databaseUrl) });
    directory = await mkdtemp(join(tmpdir(), 'music-map-geo-e2e-'));
  }, 30_000);

  afterAll(async () => {
    await reader?.$disconnect();
    if (directory) {
      await Promise.all(
        files.map(async (file) => {
          await unlink(join(directory, file)).catch(
            (error: NodeJS.ErrnoException) => {
              if (error.code !== 'ENOENT') throw error;
            },
          );
        }),
      );
      await rmdir(directory);
    }
  });

  async function writeFixture(
    countries: unknown[],
    regions: unknown[],
    cities: unknown[],
  ) {
    const data = [
      { objects: { countries: { geometries: countries } } },
      { objects: { regions: { geometries: regions } } },
      cities,
    ];
    await Promise.all(
      files.map((file, i) =>
        writeFile(join(directory, file), JSON.stringify(data[i])),
      ),
    );
  }

  async function runImport(dryRun = false, applicationName?: string) {
    const importerClient = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: databaseUrl,
        application_name: applicationName,
      }),
    });
    try {
      return await new GeographyImporter(importerClient).run(directory, dryRun);
    } finally {
      await importerClient.$disconnect();
    }
  }

  function snapshot(prefix: string) {
    return reader.geoArea.findMany({
      where: { mapId: { startsWith: prefix } },
      orderBy: { id: 'asc' },
    });
  }

  it('imports valid rows, reports rejected rows and preserves every accepted map ID', async () => {
    const f = fixture();
    const noRegionId = `${f.prefix}0007`;
    const duplicate = { ...f.city, id: `${f.prefix}duplicate` };
    await writeFixture(
      [
        f.country,
        { id: f.otherCountry, properties: { name: 'Other country' } },
      ],
      [
        f.region,
        {
          id: `${f.prefix}orphan-region`,
          properties: { name: 'Orphan', countryCode: 'SYNTH-MISSING' },
        },
      ],
      [
        f.city,
        {
          id: noRegionId,
          name: 'City without region',
          countryCode: f.countryId,
        },
        {
          ...f.city,
          id: `${f.prefix}no-country`,
          countryCode: 'SYNTH-MISSING',
        },
        {
          ...f.city,
          id: `${f.prefix}wrong-country`,
          countryCode: f.otherCountry,
        },
        { ...f.city, id: `${f.prefix}bad-coordinates`, coordinates: [181, 90] },
        {
          ...f.city,
          id: `${f.prefix}invalid-region`,
          regionId: `${f.prefix}missing`,
        },
        duplicate,
        duplicate,
      ],
    );

    const sourceBefore = await reader.dataSource.findUnique({
      where: { code: 'frontend_geo' },
    });
    const preview = await runImport(true);
    expect(await snapshot(f.prefix)).toEqual([]);
    expect(
      await reader.dataSource.findUnique({ where: { code: 'frontend_geo' } }),
    ).toEqual(sourceBefore);
    const applied = await runImport();
    expect(applied).toEqual({ ...preview, dryRun: false });
    expect(applied.counts).toMatchObject({
      COUNTRY: { input: 2, created: 2, skipped: 0 },
      REGION: { input: 2, created: 1, skipped: 1 },
      CITY: { input: 8, created: 2, skipped: 6 },
    });
    expect(applied.reasons).toEqual({
      unconfirmed_country: 2,
      unconfirmed_region: 1,
      conflicting_hierarchy: 1,
      invalid_fields: 1,
      duplicate_map_id: 2,
    });
    expect(applied.missingCountryCodes).toEqual({ 'SYNTH-MISSING': 2 });
    expect(applied.issues).toContainEqual(
      expect.objectContaining({
        index: 4,
        kind: 'CITY',
        reason: 'invalid_fields',
        fields: ['coordinates.0'],
      }),
    );

    const first = await snapshot(f.prefix);
    expect(first.map(({ mapId }) => mapId).sort()).toEqual(
      [f.countryId, f.otherCountry, f.regionId, f.cityId, noRegionId].sort(),
    );
    const areas = new Map(first.map((area) => [area.mapId, area]));
    expect(areas.get(f.countryId)).toMatchObject({
      name: f.country.properties.name,
      mapRank: 0,
      latitude: null,
      longitude: null,
      isoAlpha2: null,
      isoAlpha3: null,
    });
    expect(areas.get(f.regionId)).toMatchObject({
      countryId: areas.get(f.countryId)?.id,
      latitude: null,
      longitude: null,
      iso3166_2: null,
    });
    expect(areas.get(f.cityId)).toMatchObject({
      countryId: areas.get(f.countryId)?.id,
      regionId: areas.get(f.regionId)?.id,
      latitude: -21.4,
      longitude: 0,
      mapRank: 0,
      populationRank: 14,
    });
    expect(areas.get(noRegionId)).toMatchObject({
      countryId: areas.get(f.countryId)?.id,
      regionId: null,
    });

    const repeated = await runImport();
    expect(repeated.counts).toMatchObject({
      COUNTRY: { created: 0, updated: 0, unchanged: 2 },
      REGION: { created: 0, updated: 0, unchanged: 1 },
      CITY: { created: 0, updated: 0, unchanged: 2 },
    });
    expect(repeated.issues).toEqual(applied.issues);
    expect(await snapshot(f.prefix)).toEqual(first);
  });

  it('resolves SSD only to a confirmed SDS country and preserves map IDs', async () => {
    const f = fixture();
    const city = { ...f.city, regionId: undefined, countryCode: 'SSD' };
    await writeFixture([], [], [city]);
    const missing = await runImport(true);
    expect(missing.missingCountryCodes).toEqual({ SSD: 1 });
    expect(await snapshot(f.prefix)).toEqual([]);

    await writeFixture(
      [{ id: 'SDS', properties: { name: 'Южный Судан' } }],
      [],
      [city],
    );
    const result = await runImport();
    expect(result.counts.CITY).toMatchObject({ created: 1, skipped: 0 });
    expect(result.missingCountryCodes).toEqual({});
    const country = await reader.geoArea.findUniqueOrThrow({
      where: { kind_mapId: { kind: 'COUNTRY', mapId: 'SDS' } },
    });
    expect(country).toMatchObject({
      mapId: 'SDS',
      isoAlpha2: 'SS',
      isoAlpha3: 'SSD',
    });
    expect(await snapshot(f.prefix)).toMatchObject([
      { mapId: f.cityId, countryId: country.id, regionId: null },
    ]);
    expect(
      await reader.geoArea.findUnique({
        where: { kind_mapId: { kind: 'COUNTRY', mapId: 'SSD' } },
      }),
    ).toBeNull();
    const repeat = await runImport();
    expect(repeat.counts.COUNTRY.unchanged).toBe(1);
    expect(repeat.counts.CITY.unchanged).toBe(1);
  });

  it('updates supplied fields and preserves established data absent from the source', async () => {
    const f = fixture();
    const retainedId = `${f.prefix}retained`;
    await writeFixture(
      [f.country],
      [f.region],
      [f.city, { ...f.city, id: retainedId }],
    );
    await runImport();
    const first = await snapshot(f.prefix);
    await writeFixture(
      [f.country],
      [f.region],
      [{ id: f.cityId, countryCode: f.countryId, name: 'Updated city name' }],
    );
    expect((await runImport(true)).counts.CITY.updated).toBe(1);
    expect(await snapshot(f.prefix)).toEqual(first);
    expect((await runImport()).counts.CITY.updated).toBe(1);
    const previous = first.find(({ mapId }) => mapId === f.cityId);
    const after = await snapshot(f.prefix);
    expect(after.find(({ mapId }) => mapId === f.cityId)).toMatchObject({
      id: previous?.id,
      name: 'Updated city name',
      regionId: previous?.regionId,
      latitude: previous?.latitude,
      longitude: previous?.longitude,
      mapRank: previous?.mapRank,
      populationRank: previous?.populationRank,
    });
    expect(after.find(({ mapId }) => mapId === retainedId)).toEqual(
      first.find(({ mapId }) => mapId === retainedId),
    );
  });

  it('refuses another writer and allows dry-run while the shared import lock is held', async () => {
    const f = fixture();
    await writeFixture([f.country], [], []);
    const observer = new Client({ connectionString: databaseUrl });
    await observer.connect();
    try {
      await observer.query('SELECT pg_advisory_lock($1::bigint)', [
        importLockKey.toString(),
      ]);
      await expect(runImport()).rejects.toThrow(
        'уже выполняется пишущий импорт',
      );
      expect((await runImport(true)).counts.COUNTRY.created).toBe(1);
      expect(await snapshot(f.prefix)).toEqual([]);
    } finally {
      await observer.end();
    }
    expect((await runImport()).counts.COUNTRY.created).toBe(1);
  });

  it('writes on the locked backend and stops if that session is lost', async () => {
    const f = fixture();
    await writeFixture([f.country], [], []);
    const name = `geo-e2e-${randomUUID()}`;
    const observer = new Client({ connectionString: databaseUrl });
    await observer.connect();
    try {
      await observer.query('BEGIN');
      await observer.query('LOCK TABLE public.geo_area IN SHARE MODE');
      const importing = runImport(false, name).then(
        () => null,
        (error: unknown) => error,
      );
      try {
        let pid: number | undefined;
        for (let attempt = 0; attempt < 50 && pid === undefined; attempt++) {
          await observer.query('SELECT pg_stat_clear_snapshot()');
          const { rows } = await observer.query<{ pid: number }>(
            `
            SELECT a.pid FROM pg_stat_activity a
            WHERE a.application_name = $1 AND a.datname = current_database()
              AND EXISTS (SELECT FROM pg_locks WHERE pid = a.pid AND locktype = 'advisory' AND granted)
              AND EXISTS (SELECT FROM pg_locks WHERE pid = a.pid
                AND relation = 'public.geo_area'::regclass AND mode = 'RowExclusiveLock' AND NOT granted)
          `,
            [name],
          );
          pid = rows[0]?.pid;
          if (pid === undefined) await delay(50);
        }
        expect(pid).toBeDefined();
        const { rows } = await observer.query<{ terminated: boolean }>(
          'SELECT pg_terminate_backend($1) AS terminated',
          [pid],
        );
        expect(rows[0]?.terminated).toBe(true);
        expect(await importing).toBeInstanceOf(Error);
      } finally {
        await observer.query('ROLLBACK');
        await importing;
      }
    } finally {
      await observer.end();
    }
    expect(await snapshot(f.prefix)).toEqual([]);
    expect((await runImport()).counts.COUNTRY.created).toBe(1);
  }, 15_000);
});
