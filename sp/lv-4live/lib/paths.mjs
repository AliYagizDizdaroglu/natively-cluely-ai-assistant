import { createHash } from 'node:crypto';
// lv-1205 shared paths and the three roster definitions (PREREG.frozen.md section 1). Constants only.
export const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
export const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
export const HERE = `${SP}/lv-4live`;
export const KEYDIR = `${SP}/lv-4live-key`;
export const RUNS = `${MAIN}/electron/test/golden/interview60.runs`;
export const GOLDEN = `${MAIN}/electron/test/golden`;
export const SEED = 20261205;
export const CAPTURED_HIGH = 'interview60.answers.gemini-3.5-flash-lite_captured-high.json';
export const ROSTERS = [
  { roster: 'live40', tag: 'L', qwenRoster: 'b1', run: '2026-12-04T03-22-53-b1-final', expected: 43 },
  { roster: 'holdout40', tag: 'H', qwenRoster: 'h40d', run: '2026-10-02T11-39-41-h40d', expected: 44 },
  { roster: 'scenario50', tag: 'S', qwenRoster: 's50m', run: '2026-09-22T08-22-50-s50m', expected: 39 },
];
export const QWEN_FILES = { 'QWEN-r1': `${SP}/bq-1204/out/b1.json`, 'QWEN-r3': `${SP}/bq-1204/out/b10.json` };
export const RUBRIC_FROM = `${RUNS}/2026-09-20T11-22-43-s50k/interview60.judge.pairs.json`;
export const sha12 = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12);
