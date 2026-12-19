import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { Prisma, PrismaClient } from '../src/generated/prisma/client.js';
import { deployTestMigrations, getTestDatabaseUrl } from './e2e-database.js';

const observedAt = new Date('2026-12-15T12:00:00Z');

function postgresError(code: string, constraint: string) {
  return {
    code: 'P2010',
    meta: {
      driverAdapterError: {
        cause: {
          originalCode: code,
          originalMessage: expect.stringContaining(constraint),
        },
      },
    },
  };
}

async function createGeography(tx: Prisma.TransactionClient) {
  const sourceCode = `e2e-${randomUUID()}`;
  await tx.dataSource.create({
    data: { code: sourceCode, name: 'E2E source' },
  });

  const sharedMapId = `${sourceCode}-map`;
  const area = { sourceCode, observedAt, name: 'E2E area' };
  const country = await tx.geoArea.create({
    data: { ...area, kind: 'COUNTRY', mapId: sharedMapId },
  });
  const otherCountry = await tx.geoArea.create({
    data: { ...area, kind: 'COUNTRY', mapId: `${sourceCode}-other` },
  });
  const region = await tx.geoArea.create({
    data: {
      ...area,
      kind: 'REGION',
      mapId: sharedMapId,
      countryId: country.id,
    },
  });
  const city = await tx.geoArea.create({
    data: {
      ...area,
      kind: 'CITY',
      mapId: sharedMapId,
      countryId: country.id,
      regionId: region.id,
      latitude: -90,
      longitude: 180,
    },
    include: { country: true, region: true },
  });

  return { area, country, otherCountry, region, city, sharedMapId };
}

describe('Geography constraints (e2e)', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    deployTestMigrations();
    prisma = new PrismaClient({
      adapter: new PrismaPg({ connectionString: getTestDatabaseUrl() }),
    });
  }, 30_000);

  afterAll(async () => {
    await prisma?.$disconnect();
  });

  async function withGeography(
    verify: (
      tx: Prisma.TransactionClient,
      fixture: Awaited<ReturnType<typeof createGeography>>,
    ) => Promise<void>,
  ) {
    const rollback = new Error('Roll back geography test fixtures');
    try {
      await prisma.$transaction(async (tx) => {
        await verify(tx, await createGeography(tx));
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    }
  }

  it('creates a typed hierarchy, resolves both Prisma relations and allows a city without a region', async () => {
    await withGeography(async (tx, { area, country, region, city }) => {
      expect(city).toMatchObject({
        country,
        region,
        countryKind: 'COUNTRY',
        regionKind: 'REGION',
        latitude: -90,
        longitude: 180,
        observedAt,
      });

      const regionless = await tx.geoArea.create({
        data: {
          ...area,
          kind: 'CITY',
          mapId: `${area.sourceCode}-regionless`,
          countryId: country.id,
        },
        include: { country: true, region: true },
      });
      expect(regionless).toMatchObject({
        country,
        region: null,
        latitude: null,
        longitude: null,
      });
      await expect(
        tx.geoArea.update({
          where: { id: regionless.id },
          data: { regionId: region.id },
          include: { region: true },
        }),
      ).resolves.toMatchObject({ region });
    });
  });

  it.each([
    [
      'country with a parent',
      'COUNTRY',
      'country',
      null,
      '23514',
      'geo_area_hierarchy_check',
    ],
    [
      'region without a country',
      'REGION',
      null,
      null,
      '23514',
      'geo_area_hierarchy_check',
    ],
    [
      'region with a region',
      'REGION',
      'country',
      'region',
      '23514',
      'geo_area_hierarchy_check',
    ],
    [
      'city without a country',
      'CITY',
      null,
      'region',
      '23514',
      'geo_area_hierarchy_check',
    ],
    [
      'unknown area type',
      'DISTRICT',
      'country',
      'region',
      '23514',
      'geo_area_hierarchy_check',
    ],
    [
      'region used as a country',
      'CITY',
      'region',
      null,
      '23503',
      'geo_area_country_fkey',
    ],
    [
      'city used as a region',
      'CITY',
      'country',
      'city',
      '23503',
      'geo_area_region_fkey',
    ],
    [
      'region from a different country',
      'CITY',
      'otherCountry',
      'region',
      '23503',
      'geo_area_region_fkey',
    ],
  ] as const)(
    'rejects %s',
    async (_label, kind, country, region, code, constraint) => {
      await withGeography(async (tx, fixture) => {
        const countryId = country === null ? null : fixture[country].id;
        const regionId = region === null ? null : fixture[region].id;
        await expect(tx.$executeRaw`
        INSERT INTO geo_area (kind, map_id, name, country_id, region_id, source_code, observed_at)
        VALUES (${kind}, ${`${fixture.area.sourceCode}-invalid`}, ${fixture.area.name},
          ${countryId}, ${regionId}, ${fixture.area.sourceCode}, ${observedAt})
      `).rejects.toMatchObject(postgresError(code, constraint));
      });
    },
  );

  it.each([
    [0, null],
    [null, 0],
    [91, 0],
    [0, -181],
    ['NaN', 0],
    [0, 'Infinity'],
  ])('rejects latitude %s with longitude %s', async (latitude, longitude) => {
    await withGeography(async (tx, { city }) => {
      await expect(tx.$executeRaw`
        UPDATE geo_area SET latitude = ${latitude}::double precision,
          longitude = ${longitude}::double precision WHERE id = ${city.id}
      `).rejects.toMatchObject(
        postgresError('23514', 'geo_area_coordinates_check'),
      );
    });
  });

  it('enforces map ID uniqueness within a type', async () => {
    await withGeography(async (tx, { area, sharedMapId }) => {
      await expect(
        tx.geoArea.create({
          data: { ...area, kind: 'COUNTRY', mapId: sharedMapId },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });
  });

  it('rejects ISO country codes on cities', async () => {
    await withGeography(async (tx, { city }) => {
      await expect(tx.$executeRaw`
        UPDATE geo_area SET iso_alpha2 = 'ZZ' WHERE id = ${city.id}
      `).rejects.toMatchObject(
        postgresError('23514', 'geo_area_iso_alpha2_check'),
      );
    });
  });

  it('keeps source codes immutable even before any area references them', async () => {
    await withGeography(async (tx, { area }) => {
      const code = `${area.sourceCode}-unused`;
      await tx.dataSource.create({
        data: { code, name: 'Unused test source' },
      });
      await expect(tx.$executeRaw`
        UPDATE data_source SET code = ${`${code}-renamed`} WHERE code = ${code}
      `).rejects.toMatchObject(
        postgresError('23514', 'Source code is immutable'),
      );
    });
  });

  it('stores aliases and confirmed external IDs and enforces the external ID composite key', async () => {
    await withGeography(async (tx, { area, city, region }) => {
      await tx.geoAlias.create({
        data: {
          areaId: city.id,
          alias: 'City alias',
          nameKey: 'city alias',
          sourceCode: area.sourceCode,
          observedAt,
        },
      });
      const externalId = {
        sourceCode: area.sourceCode,
        namespace: 'area_mbid',
        externalId: 'e2e-id',
        areaId: city.id,
        method: 'REVIEWED',
        evidenceRef: 'e2e review reference',
        confirmedAt: observedAt,
        observedAt,
      };
      await tx.geoExternalId.create({ data: externalId });
      await tx.geoExternalId.create({
        data: { ...externalId, namespace: 'legacy_code' },
      });
      await expect(
        tx.geoArea.findUnique({
          where: { id: city.id },
          include: { aliases: true, externalIds: true },
        }),
      ).resolves.toMatchObject({
        aliases: [{ alias: 'City alias', nameKey: 'city alias' }],
        externalIds: expect.arrayContaining([
          expect.objectContaining(externalId),
        ]),
      });
      await expect(
        tx.geoExternalId.create({ data: { ...externalId, areaId: region.id } }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });
  });
});
