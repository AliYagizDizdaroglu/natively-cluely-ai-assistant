// lv-1205 step 3: assemble the two existing arms for the scored items (PREREG.frozen.md section 2). No network, no model. Prints counts and ids only.
//   QWEN-r1 / QWEN-r3 = bq-1204/out/b1.json / b10.json records (field `spoken`; ttft = Qwen request-to-first-token on local Ollama)
//   GEM               = each run folder's interview60.answers.gemini-3.5-flash-lite_captured-high.json (field `spoken`; ttft = offline replay)
// A hole = an empty/missing `spoken`, a Qwen record with a non-ok status / errClass / errors. Writes data/arms.json.
//   node arms.mjs
import fs from 'node:fs';
import { HERE, RUNS, ROSTERS, QWEN_FILES, CAPTURED_HIGH } from './lib/paths.mjs';

const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
export function qwenHole(r) {
  if (!r) return 'missing';
  if (r.status !== 'ok') return `status ${r.status}`;
  if (r.errClass != null) return 'errClass';
  if (Array.isArray(r.errors) ? r.errors.length : r.errors) return 'errors';
  if (!r.spoken || !r.spoken.trim()) return 'empty';
  return null;
}
export function assembleArms() {
  const { items } = J(`${HERE}/items.json`);
  const scored = items.filter((i) => i.scored);
  const qroster = Object.fromEntries(ROSTERS.map((R) => [R.roster, R.qwenRoster]));
  const arms = {};
  for (const [arm, f] of Object.entries(QWEN_FILES)) {
    const recs = Object.fromEntries(J(f).records.map((r) => [`${r.roster}:${r.id}`, r]));
    arms[arm] = {};
    for (const i of scored) {
      const r = recs[`${qroster[i.roster]}:${i.id}`], h = qwenHole(r);
      arms[arm][i.id] = h ? { hole: h } : { spoken: r.spoken, ttftMs: r.ttft ?? null };
    }
  }
  const gemByRun = Object.fromEntries(ROSTERS.map((R) => [R.roster, J(`${RUNS}/${R.run}/${CAPTURED_HIGH}`)]));
  arms.GEM = {};
  for (const i of scored) {
    const r = gemByRun[i.roster][i.id];
    arms.GEM[i.id] = !r ? { hole: 'missing' } : !r.spoken || !r.spoken.trim() ? { hole: 'empty' } : { spoken: r.spoken, ttftMs: r.ttft ?? null };
  }
  return arms;
}
if (process.argv[1] && import.meta.url.endsWith(encodeURI(process.argv[1].replace(/\\/g, '/').split('/').pop()))) {
  const arms = assembleArms();
  fs.mkdirSync(`${HERE}/data`, { recursive: true });
  fs.writeFileSync(`${HERE}/data/arms.json`, JSON.stringify(arms, null, 1));
  for (const [arm, m] of Object.entries(arms)) {
    const holes = Object.entries(m).filter(([, v]) => v.hole);
    console.log(`${arm}: ${Object.keys(m).length} items, ${holes.length} holes${holes.length ? ` (${holes.map(([id, v]) => `${id}:${v.hole}`).join(', ')})` : ''}`);
  }
}
