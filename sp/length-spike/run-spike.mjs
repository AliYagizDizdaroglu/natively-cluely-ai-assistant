// Length spike step 1 runner: 4 arms x 42 ids x 1 rep through MAIN's interview60.answers.mjs (gemini-3.5-flash-lite HIGH, as the app),
// the af bench's exact invocation (key only via node --env-file; never read here). THIS CALLS GEMINI (168 requests) unless --plan.
// Then prints spoken-word p50/p90 per arm (built chain's `spoken`, af common.mjs wordCount) and TTFT p50. Report-only: no grading, no verdict.
//   node run-spike.mjs --plan | node run-spike.mjs | node run-spike.mjs --words
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant', GOLDEN = `${MAIN}/electron/test/golden`;
const HERE = `${SP}/length-spike`, RUNS = `${HERE}/runs`;
const { loadLive40, expectedIds, wordCount, median, pctile } = await import(pathToFileURL(`${SP}/overnight-1020/af/bench/common.mjs`).href);
const MODEL = 'gemini-3.5-flash-lite';
const ARMS = ['A0', 'A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7'].map((a) => ({ arm: a, tag: `ls${a.toLowerCase()}`, captured: `${HERE}/arms/captured.${a}.json` }));
const inGolden = (r) => `${GOLDEN}/interview60.answers.${MODEL}_${r.tag}.json`, inRuns = (r) => `${RUNS}/${r.tag}.json`;
const ids = expectedIds(await loadLive40());
const missing = (s) => ids.filter((id) => !s?.[id]?.spoken || s[id].transientError);
const argv = process.argv.slice(2);
if (argv.includes('--words')) {
  for (const r of ARMS) {
    if (!fs.existsSync(inRuns(r))) { console.log(`${r.arm}: no run`); continue; }
    const s = JSON.parse(fs.readFileSync(inRuns(r), 'utf8')), w = ids.map((id) => wordCount(s[id].spoken)), t = ids.map((id) => s[id].ttft).filter(Number.isFinite);
    console.log(`${r.arm}: n ${w.length} words p50 ${median(w)} p90 ${pctile(w, 0.9)} mean ${(w.reduce((a, b) => a + b, 0) / w.length).toFixed(1)}; ttft p50 ${median(t)} ms; missing ${missing(s).length}`);
  }
  process.exit(0);
}
for (const r of ARMS) { if (!fs.existsSync(r.captured)) throw new Error(`${r.captured} missing: run build-ablations.mjs`); if (fs.existsSync(inGolden(r))) throw new Error(`stale ${path.basename(inGolden(r))} in MAIN golden: move it away`); }
console.log(`spike: ${ARMS.length} arms x ${ids.length} = ${ARMS.length * ids.length} requests (${MODEL} HIGH)`);
if (argv.includes('--plan')) process.exit(0);
fs.mkdirSync(RUNS, { recursive: true });
for (const r of ARMS) {
  if (fs.existsSync(inRuns(r)) && missing(JSON.parse(fs.readFileSync(inRuns(r), 'utf8'))).length === 0) { console.log(`${r.arm}: complete, skipped`); continue; }
  if (fs.existsSync(inRuns(r))) fs.copyFileSync(inRuns(r), inGolden(r));
  let left = ids;
  for (let pass = 0; pass < 3 && left.length; pass++) {
    const p = spawnSync(process.execPath, ['--env-file=' + `${MAIN}/.env`, `${GOLDEN}/interview60.answers.mjs`, '--model', MODEL, '--thinking', 'HIGH', '--tag', r.tag, '--captured', r.captured, '--only', ids.join(',')], { cwd: MAIN, encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, NATIVELY_ROSTER: 'live40' } });
    left = missing(fs.existsSync(inGolden(r)) ? JSON.parse(fs.readFileSync(inGolden(r), 'utf8')) : {});
    console.log(`${r.arm}: pass ${pass + 1} exit ${p.status}; ${ids.length - left.length}/${ids.length}`);
    if (p.status !== 0 && p.status !== null) { console.log(`${r.arm}: runner exit ${p.status}: ${(p.stderr || '').trim().split('\n').pop().slice(0, 160)}`); break; }
  }
  if (fs.existsSync(inGolden(r))) { fs.copyFileSync(inGolden(r), inRuns(r)); fs.rmSync(inGolden(r)); }
  if (left.length) { console.log(`${r.arm}: INCOMPLETE ${left.length}; stopping`); process.exit(1); }
}
console.log('spike: all arms complete');
