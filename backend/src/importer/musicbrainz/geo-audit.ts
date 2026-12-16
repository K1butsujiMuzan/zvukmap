import { parseArgs } from 'node:util';
import { readFile, writeFile } from 'node:fs/promises';
import { references, digest } from '../geography/reference.js';
import { snapshot } from './input.js';
import { buildIndex } from './areas.js';
import { audit } from './geo-reference.js';

const {
  values: { area, references: directory, out, check },
} = parseArgs({
  options: {
    area: { type: 'string' },
    references: { type: 'string' },
    out: { type: 'string' },
    check: { type: 'string' },
  },
});
if (!area || !directory || (out && check))
  throw Error('--area FILE --references DIR [--out FILE | --check FILE]');
const signal = new AbortController().signal;
const { before, sha256, metadata } = await snapshot(area, signal);
const index = await buildIndex(area, before, signal);
const { places, refs, stats, files, mapHashes } = await references(directory);
const { groups, reasons, rows } = audit(index, places, refs);
const manifest =
  JSON.stringify({
    version: 'geo-1',
    area: { sha256, metadata },
    files,
    map: mapHashes,
    rows,
  }) + '\n';
if (check && (await readFile(check, 'utf8')) !== manifest)
  throw Error('MANIFEST_MISMATCH');
if (out) await writeFile(out, manifest, { flag: 'wx' });
console.log(
  JSON.stringify(
    {
      stats,
      groups,
      reasons,
      rows: rows.length,
      sha256: digest(manifest),
      checked: !!check,
    },
    null,
    2,
  ),
);
