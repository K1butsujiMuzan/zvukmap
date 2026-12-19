import { detailRunner } from './detail-run.js';
import { maxFacts, parseRecording } from './recording.js';
import { initial, saveRecordings } from './recording-batch.js';
const runner = detailRunner(
  'recording',
  'mb-recording-1',
  initial,
  parseRecording,
  saveRecordings,
  (r) => (r.kind === 'recording' ? r.credits.length + r.isrcs.length : 0),
  maxFacts,
);
export const loadRecordings = runner.load;
export const importRecordings = runner.runImport;
