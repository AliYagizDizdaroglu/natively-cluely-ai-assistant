// bq-1204 file loading for the tally/export: out/<block>.json = {header, records}; out/events.jsonl; blind/KEY.json; grade/verdicts/<tag>.json.
import fs from 'node:fs';
import path from 'node:path';

export function loadBlocks(outDir) {
  if (!fs.existsSync(outDir)) return [];
  return fs.readdirSync(outDir).filter((f) => /^b\d+.*\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(outDir, f), 'utf8')));
}
export function loadEvents(outDir) {
  const f = path.join(outDir, 'events.jsonl');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
}
export function loadVerdicts(dir) {
  const out = {}; if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) out[f.replace(/\.json$/, '')] = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  return out;
}
