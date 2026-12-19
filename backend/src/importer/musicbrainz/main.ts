import {
  analyzeReleases,
  importReleases,
  loadReleases,
} from './release-run.js';
import { analyzeRecordings } from './recording.js';
import { importRecordings, loadRecordings } from './recording-run.js';
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client.js';
import { areaSchema } from '../../integrations/musicbrainz/dto.js';
import { lines, snapshot } from './input.js';
import { load, options, prepare, runImport } from './run.js';
import { enrich, loadEnrichment } from './enrich.js';
import { analyzeGroups } from './release-group.js';
import { importGroups, loadGroups } from './release-group-run.js';

const cancel = new AbortController();
for (const event of ['SIGINT', 'SIGTERM'] as const)
  process.once(event, () => cancel.abort());
function positive(value: string | undefined) {
  if (
    !value ||
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(+value) ||
    +value < 1
  )
    throw new Error('INVALID_ARGUMENTS');
  return +value;
}
async function main() {
  const [command, ...args] = process.argv.slice(2);
  const url = process.env.DATABASE_URL;
  if (
    [
      'resume',
      'report',
      'enrich-resume',
      'enrich-report',
      'release-report',
      'release-resume',
      'recording-report',
      'recording-resume',
      'release-group-resume',
      'release-group-report',
    ].includes(command)
  ) {
    if (!url || args.length !== 1) throw new Error('INVALID_ARGUMENTS');
    const id = positive(args[0]);
    if (command === 'release-resume')
      return importReleases(url, id, cancel.signal, announce);
    if (command === 'recording-resume')
      return importRecordings(url, id, cancel.signal, announce);
    if (command === 'release-group-resume')
      return importGroups(url, id, cancel.signal, announce);
    if (command === 'enrich-resume')
      return enrich(url, id, cancel.signal, announce);
    if (command === 'resume')
      return runImport(url, id, cancel.signal, announce);
    const db = new PrismaClient({
      adapter: new PrismaPg({ connectionString: url }),
    });
    try {
      const run =
        command === 'release-report'
          ? await loadReleases(db, id)
          : command === 'recording-report'
            ? await loadRecordings(db, id)
            : command === 'release-group-report'
              ? await loadGroups(db, id)
              : command === 'enrich-report'
                ? await loadEnrichment(db, id)
                : await load(db, id);
      const issues = await db.importIssue.groupBy({
        by: ['code'],
        where: { runId: id },
        _count: true,
      });
      return { ...run, issues };
    } finally {
      await db.$disconnect();
    }
  }
  const { values: v } = parseArgs({
    args,
    options: {
      match: { type: 'boolean' },
      file: { type: 'string' },
      countries: { type: 'string' },
      'max-lines': { type: 'string' },
      limit: { type: 'string' },
      all: { type: 'boolean' },
      genres: { type: 'boolean' },
      batch: { type: 'string' },
      timestamp: { type: 'string' },
      area: { type: 'boolean' },
      'area-file': { type: 'string' },
    },
  });
  if (['release', 'release-all', 'release-analyze'].includes(command)) {
    if (v.area || v['area-file'] !== undefined || v.genres || v.all)
      throw new Error('INVALID_ARGUMENTS');
    const file = resolve(v.file ?? 'data/musicbrainz/dumps/release.tar.xz');
    const countries = [
      ...new Set(v.countries?.toUpperCase().split(',') ?? []),
    ].sort();
    const limit = v.limit === undefined ? null : positive(v.limit);
    const maxLines =
      v['max-lines'] === undefined ? null : positive(v['max-lines']);
    if (command === 'release-analyze') {
      if (
        v.timestamp !== undefined ||
        v.batch !== undefined ||
        maxLines ||
        (v.match && !url) ||
        (countries.length && !v.match) ||
        countries.some((c) => !/^[A-Z]{2}$/.test(c))
      )
        throw new Error('INVALID_ARGUMENTS');
      return analyzeReleases(
        file,
        limit ?? 100,
        cancel.signal,
        countries,
        v.match ? url : undefined,
      );
    }
    if (!url || v.match || (command === 'release') !== !!limit)
      throw new Error('INVALID_ARGUMENTS');
    return importReleases(
      url,
      {
        file,
        countries,
        limit,
        maxLines,
        batch: positive(v.batch ?? '100'),
        timestamp: v.timestamp ?? null,
      },
      cancel.signal,
      announce,
    );
  }
  if (v.match) throw new Error('INVALID_ARGUMENTS');
  if (['recording', 'recording-all', 'recording-analyze'].includes(command)) {
    if (v.area || v['area-file'] !== undefined || v.all || v.genres)
      throw new Error('INVALID_ARGUMENTS');
    const file = resolve(v.file ?? 'data/musicbrainz/dumps/recording.tar.xz');
    const limit = v.limit === undefined ? null : positive(v.limit);
    const maxLines =
      v['max-lines'] === undefined ? null : positive(v['max-lines']);
    if (command === 'recording-analyze') {
      if (
        v.timestamp !== undefined ||
        v.batch !== undefined ||
        v.countries !== undefined ||
        maxLines !== null
      )
        throw new Error('INVALID_ARGUMENTS');
      return analyzeRecordings(file, limit, cancel.signal);
    }
    if (!url || (command === 'recording') !== !!limit)
      throw new Error('INVALID_ARGUMENTS');
    return importRecordings(
      url,
      {
        file,
        limit,
        maxLines,
        batch: positive(v.batch ?? '500'),
        countries: v.countries?.toUpperCase().split(',') ?? [],
        timestamp: v.timestamp ?? null,
      },
      cancel.signal,
      announce,
    );
  }
  if (v['max-lines'] !== undefined) throw new Error('INVALID_ARGUMENTS');
  if (
    ['release-group', 'release-group-all', 'release-group-analyze'].includes(
      command,
    )
  ) {
    if (v.area || v['area-file'] || v.all || v.genres)
      throw new Error('INVALID_ARGUMENTS');
    const file = resolve(
      v.file ?? 'data/musicbrainz/dumps/release-group.tar.xz',
    );
    const limit = v.limit === undefined ? null : positive(v.limit);
    if (command === 'release-group-analyze') {
      if (v.timestamp || v.batch || v.countries)
        throw new Error('INVALID_ARGUMENTS');
      return analyzeGroups(file, limit ?? 100, cancel.signal);
    }
    if (!url || (command === 'release-group') !== !!limit)
      throw new Error('INVALID_ARGUMENTS');
    return importGroups(
      url,
      {
        file,
        countries: v.countries?.toUpperCase().split(',') ?? [],
        batch: positive(v.batch ?? '500'),
        limit,
        timestamp: v.timestamp ?? null,
      },
      cancel.signal,
      announce,
    );
  }
  const entity = v.area ? 'area' : 'artist';
  const file = resolve(
    v.file ?? 'data/musicbrainz/dumps/' + entity + '.tar.xz',
  );
  const config = options.parse({
    file,
    areaFile: resolve(v['area-file'] ?? 'data/musicbrainz/dumps/area.tar.xz'),
    countries: v.countries?.toUpperCase().split(',') ?? [],
    limit: v.limit === undefined ? null : positive(v.limit),
    batch: positive(v.batch ?? '50'),
    timestamp: v.timestamp ?? null,
  });
  if (command === 'enrich' || command === 'enrich-all') {
    if (
      !url ||
      v.area ||
      v['area-file'] ||
      v.all ||
      (command === 'enrich') !== !!config.limit
    )
      throw new Error('INVALID_ARGUMENTS');
    return enrich(
      url,
      {
        file,
        countries: config.countries,
        limit: config.limit,
        batch: config.batch,
        timestamp: config.timestamp,
        genres: v.genres ?? false,
      },
      cancel.signal,
      announce,
    );
  }
  if (v.genres) throw new Error('INVALID_ARGUMENTS');
  if (
    command === 'analyze' &&
    !v.all &&
    !v.timestamp &&
    !v.batch &&
    !(v.area && v.countries)
  ) {
    const { sha256, metadata } = await snapshot(file, cancel.signal);
    const summary: Record<string, number> = {};
    const types = Object.create(null) as Record<string, number>;
    const geography = { withGeography: 0, withoutGeography: 0, unavailable: 0 };
    let read = 0;
    for await (const line of lines(file, cancel.signal, entity)) {
      let key: string;
      if (v.area) {
        try {
          key = areaSchema.safeParse(JSON.parse(line ?? '')).success
            ? 'valid'
            : 'invalid';
        } catch {
          key = 'invalid';
        }
      } else {
        const { result, artist } = prepare(line, config.countries);
        key = typeof result === 'string' ? result : 'eligible';
        const type = artist ? (artist.type ?? '(missing)') : '(invalid)';
        types[type] = (types[type] ?? 0) + 1;
        if (!artist) geography.unavailable++;
        else if (
          artist.countryCode ||
          [artist.area, artist.beginArea, artist.endArea].some(
            (area) =>
              area &&
              (area.mbid ||
                area.name ||
                area.iso3166Alpha2?.length ||
                area.iso3166Subdivisions?.length ||
                area.iso3166FormerCountries?.length),
          )
        )
          geography.withGeography++;
        else geography.withoutGeography++;
      }
      summary[key] = (summary[key] ?? 0) + 1;
      if (++read === (config.limit ?? 100)) break;
    }
    return {
      sha256,
      metadata,
      read,
      summary,
      ...(v.area ? {} : { types, geography }),
    };
  }
  if (command !== 'import' || !url || v.area || !!v.all === !!config.limit)
    throw new Error('INVALID_ARGUMENTS');
  return runImport(url, config, cancel.signal, announce);
}
function announce(id: number) {
  console.error(JSON.stringify({ runId: id }));
}
const started = performance.now();
try {
  const result = await main();
  console.log(
    JSON.stringify({
      ...result,
      ms: Math.round(performance.now() - started),
      maxRssKiB: process.resourceUsage().maxRSS,
    }),
  );
} catch (error) {
  const message = error instanceof Error ? error.message : '';
  console.error(
    cancel.signal.aborted
      ? 'CANCELLED'
      : /^[A-Z_0-9]{3,48}$/.test(message)
        ? message
        : 'IMPORT_ERROR: check arguments, input, tar and database',
  );
  process.exitCode = 1;
}
