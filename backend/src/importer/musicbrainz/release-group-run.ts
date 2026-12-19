import { detailRunner } from './detail-run.js';
import { parseGroup } from './release-group.js';
import { initial, saveGroups } from './release-group-batch.js';
export const { load: loadGroups, runImport: importGroups } = detailRunner(
  'release-group',
  'mb-release-group-1',
  initial,
  parseGroup,
  saveGroups,
);
