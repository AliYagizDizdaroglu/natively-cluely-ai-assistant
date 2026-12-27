// lv-1205: extract one Live rep file (runs/<name>.json) -> runs/<name>.extract.json (answers + reliability). Answers live ONLY in that file.
import fs from 'node:fs';
import { HERE } from './paths.mjs';
import { extractRun } from './extract.mjs';
import { loadAppFilter } from './app-filter.mjs';

export async function extractRunFile(name, { filter = loadAppFilter() } = {}) {
  const run = JSON.parse(fs.readFileSync(`${HERE}/runs/${name}.json`, 'utf8'));
  const items = JSON.parse(fs.readFileSync(`${HERE}/items.json`, 'utf8')).items;
  const noAudio = items.filter((i) => i.noAudio).map((i) => i.id);
  const r = await extractRun(run, { filter, noAudio });
  fs.writeFileSync(`${HERE}/runs/${name}.extract.json`, JSON.stringify({ name, rep: run.rep, dry: run.dry, noAudio, reliability: r.reliability, items: r.items }, null, 1));
  return r;
}
export const reliabilityLine = (r) => `scored ${r.scored}, answered ${r.answered}, holes ${r.holes} (${Object.entries(r.holeIds.reduce((a, id) => { const k = r.holeReasons[id]; a[k] = (a[k] || 0) + 1; return a; }, {})).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}); 1011 closes ${r.closes1011}, other abnormal ${r.otherAbnormal}, silence ${r.silence}, holding lines ${r.holdingLines} in ${r.holdingItems} items, apologies ${r.apologies}, premature ${r.prematureItems} items, short answers ${r.shortAnswers}, retries ${r.retriesUsed}, chains failed twice ${r.chainsFailedTwice}`;
