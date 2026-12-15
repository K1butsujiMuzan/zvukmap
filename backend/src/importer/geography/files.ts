import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';

export const areaKinds = ['COUNTRY', 'REGION', 'CITY'] as const;
export type AreaKind = (typeof areaKinds)[number];

const text = z
  .string()
  .refine((value) => /\S/.test(value) && !value.includes('\0'));
const mapId = text.refine((value) => Buffer.byteLength(value) <= 512);
const rank = z.int32();

const atlasCountry = z.object({
  id: mapId,
  properties: z.object({ name: text, rank: rank.optional() }),
});
const mapRegion = z.object({
  id: mapId,
  properties: z.object({
    name: text,
    countryCode: mapId,
    rank: rank.optional(),
  }),
});
const mapCity = z.object({
  id: mapId,
  name: text,
  countryCode: mapId,
  regionId: mapId.optional(),
  rank: rank.optional(),
  populationRank: rank.optional(),
  coordinates: z
    .tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
    .optional(),
});

export type AreaFields = {
  name: string;
  mapRank?: number;
  populationRank?: number;
  latitude?: number;
  longitude?: number;
  isoAlpha2?: string;
  isoAlpha3?: string;
};

type AreaInput = {
  mapId: string;
  countryCode?: string;
  regionId?: string;
  fields: AreaFields;
};

const rowSchemas = {
  COUNTRY: atlasCountry.transform(({ id, properties }): AreaInput => ({
    mapId: id,
    fields: { name: properties.name, mapRank: properties.rank },
  })),
  REGION: mapRegion.transform(({ id, properties }): AreaInput => ({
    mapId: id,
    countryCode: properties.countryCode,
    fields: { name: properties.name, mapRank: properties.rank },
  })),
  CITY: mapCity.transform((city): AreaInput => ({
    mapId: city.id,
    countryCode: city.countryCode,
    regionId: city.regionId,
    fields: {
      name: city.name,
      mapRank: city.rank,
      populationRank: city.populationRank,
      longitude: city.coordinates?.[0],
      latitude: city.coordinates?.[1],
    },
  })),
};

const sources = {
  COUNTRY: {
    file: 'atlas.json',
    schema: z
      .object({
        objects: z.object({
          countries: z.object({ geometries: z.array(z.unknown()) }),
        }),
      })
      .transform(({ objects }) => objects.countries.geometries),
  },
  REGION: {
    file: 'regions.json',
    schema: z
      .object({
        objects: z.object({
          regions: z.object({ geometries: z.array(z.unknown()) }),
        }),
      })
      .transform(({ objects }) => objects.regions.geometries),
  },
  CITY: { file: 'cities.json', schema: z.array(z.unknown()) },
} as const;

export class GeographyImportError extends Error {}

export type ImportIssue = {
  kind: AreaKind;
  index: number;
  mapId?: string;
  reason:
    | 'invalid_fields'
    | 'duplicate_map_id'
    | 'unconfirmed_country'
    | 'unconfirmed_region'
    | 'conflicting_hierarchy'
    | 'conflicting_source'
    | 'conflicting_iso';
  fields?: string[];
  countryCode?: string;
  regionId?: string;
};

export type InputRow = AreaInput & { index: number };
export type AreaFile = {
  count: number;
  rows: InputRow[];
  issues: ImportIssue[];
};

const rowIdentity = z.object({ id: mapId });

export async function readAreaFile(
  directory: string,
  kind: AreaKind,
): Promise<AreaFile> {
  const { file, schema } = sources[kind];
  let contents: unknown;
  try {
    contents = JSON.parse(await readFile(join(directory, file), 'utf8'));
  } catch {
    throw new GeographyImportError(`Не удалось прочитать ${file} как JSON.`);
  }
  const parsed = schema.safeParse(contents);
  if (!parsed.success) {
    throw new GeographyImportError(
      `Неизвестная структура географического файла ${file}.`,
    );
  }

  const rows: InputRow[] = [];
  const issues: ImportIssue[] = [];
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  const ids = parsed.data.map((raw) => {
    const identity = rowIdentity.safeParse(raw);
    if (!identity.success) return undefined;
    const id = identity.data.id;
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
    return id;
  });

  for (const [index, raw] of parsed.data.entries()) {
    const id = ids[index];
    if (id !== undefined && duplicates.has(id)) {
      issues.push({ kind, index, mapId: id, reason: 'duplicate_map_id' });
      continue;
    }

    const result = rowSchemas[kind].safeParse(raw);
    if (result.success) {
      rows.push({ ...result.data, index });
    } else {
      issues.push({
        kind,
        index,
        mapId: id,
        reason: 'invalid_fields',
        fields: [
          ...new Set(
            result.error.issues.map(({ path }) => path.join('.') || '$'),
          ),
        ],
      });
    }
  }
  return { count: parsed.data.length, rows, issues };
}
