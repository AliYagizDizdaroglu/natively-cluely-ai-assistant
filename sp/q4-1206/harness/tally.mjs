// bq-1204 tally (PREREG r3.1): out/*.json + blind/KEY.json + grade/verdicts/*.json + data/roster.json -> tally.json + a numbers-only
// summary. Refuses on wrong roster counts, ungraded files, a calibration without its original (see lib/tally-core.mjs).
// usage: node tally.mjs [--nboot 10000]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { tallyData } from './lib/tally-core.mjs';
import { loadBlocks, loadEvents, loadVerdicts } from './lib/tally-io.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export function runTally(root, { nboot = 10000, write = true } = {}) {
  const rosters = JSON.parse(fs.readFileSync(path.join(root, 'data', 'roster.json'), 'utf8'));
  const key = JSON.parse(fs.readFileSync(path.join(root, 'blind', 'KEY.json'), 'utf8'));
  const t = tallyData({ rosters, blocks: loadBlocks(path.join(root, 'out')), key, verdicts: loadVerdicts(path.join(root, 'grade', 'verdicts')), events: loadEvents(path.join(root, 'out')), nboot });
  if (write) fs.writeFileSync(path.join(root, 'tally.json'), JSON.stringify(t, null, 1));
  return t;
}
export function summary(t) {
  const L = [`VERDICT ${t.decision.verdict}`, `keeps ${t.decision.keeps.join(',') || '-'} | undecided ${t.decision.undecided.join(',') || '-'} | inconclusive ${t.decision.inconclusive.join(',') || '-'} | failed ${t.decision.failed.join(',') || '-'}`];
  const q = t.quality; L.push(`matched R ${q.R} (B ${q.matched.B.join(',')} / Q ${q.matched.Q.join(',')}) D ${q.D?.toFixed?.(2)} per 43 | CI p30 ${q.ci?.p30?.toFixed(2)} p95 ${q.ci?.p95?.toFixed(2)} | W B ${q.W?.B} Q ${q.W?.Q} | SW B ${q.SW?.B} Q ${q.SW?.Q}`);
  for (const [k, g] of Object.entries(t.gates)) L.push(`  ${k.padEnd(4)} ${g.state}${g.why ? ' (' + g.why + ')' : ''}`);
  for (const [k, v] of Object.entries(t.speed.modeTable)) L.push(`  ${k.padEnd(10)} n ${v.n} p50 ${v.p50} p90 ${v.p90} misses ${v.misses} fullRead ${v.fullReadShare}`);
  return L.join('\n');
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--nboot');
  try { console.log(summary(runTally(HERE, { nboot: i > 0 ? Number(process.argv[i + 1]) : 10000 }))); } catch (e) { console.log(`TALLY REFUSED: ${e.message}`); process.exit(2); }
}
