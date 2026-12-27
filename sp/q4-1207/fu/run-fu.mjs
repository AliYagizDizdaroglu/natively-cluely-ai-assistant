// q4-1207 fu runner (PREREG.md): the 31 follow-ups, 4 runs per model in ABBA order, on the q4-1206 harness (env-real + replayer),
// with clients and sampling unchanged. Rerun-safe: skips a run whose out/fu<k>.json is complete. Prints numbers only.
// usage: node run-fu.mjs                  (the real run -> out/)
//        node run-fu.mjs --smoke 2        (first 2 follow-ups per roster, runs B1 + Q1 only -> out-smoke/; a live shape check)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const H = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1206/harness';
const imp = (p) => import(pathToFileURL(path.join(H, p)).href);
const { makeRealEnv } = await imp('lib/env-real.mjs');
const { loadAppChain } = await imp('lib/app-chain.mjs');
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

const smokeN = process.argv.includes('--smoke') ? Number(process.argv[process.argv.indexOf('--smoke') + 1]) : null;
export const ORDER = [['B', 1], ['Q', 1], ['Q', 2], ['B', 2], ['B', 3], ['Q', 3], ['Q', 4], ['B', 4]];
const order = smokeN ? ORDER.slice(0, 2) : ORDER;

const all = J(path.join(H, 'data', 'roster.json'));
const rosters = Object.fromEntries(Object.entries(all).map(([r, v]) => { const ids = v.ids.filter((id) => /F$/.test(id)); return [r, { ...v, ids: smokeN ? ids.slice(0, smokeN) : ids }]; }));
const nItems = Object.values(rosters).reduce((a, v) => a + v.ids.length, 0);
if (!smokeN && nItems !== 31) throw new Error(`REFUSED: ${nItems} follow-ups, PREREG says 31`);
const prompts = Object.fromEntries(['b1', 'h40d', 's50m'].map((r) => [r, J(path.join(H, 'data', `prompts.${r}.json`))]));
for (const [r, v] of Object.entries(rosters)) for (const id of v.ids) if (!prompts[r][id]?.system || !prompts[r][id]?.user) throw new Error(`REFUSED: no recorded prompt for ${r}:${id}`);

const root = smokeN ? path.join(HERE, 'smoke') : HERE;
fs.mkdirSync(root, { recursive: true });
const chain = await loadAppChain();
const env = makeRealEnv({ root, rosters, prompts, chain, stopAtMs: Date.now() + 6 * 3600000 });
const outDir = path.join(root, 'out');

let hot = false;
async function beforeQuestion() {   // the harness thermal rule, reduced: wait up to 3 min above 75 C; 90 C voids the run
  const t0 = Date.now(); let t = env.gpuTempC();
  while (t > 75 && t < 90 && Date.now() - t0 < 180000) { await env.sleep(3000); t = env.gpuTempC(); }
  if (!(t < 90)) hot = true;
  return { startTemp: t, waitedMs: Date.now() - t0 };
}
const guard = () => (hot ? { kind: 'external', cause: 'thermal' } : env.wowRunning() ? { kind: 'external', cause: 'wow' } : null);
const bad = (recs) => ({ notOk: recs.filter((r) => r.status !== 'ok').length, holes: recs.filter((r) => !String(r.spoken ?? '').trim()).length });

async function runOnce(k, model, repeat, attempt) {
  while (env.wowRunning()) { env.log(`${new Date().toISOString()} wait-wow`); await env.sleep(60000); }
  await env.stopBonsai(); await env.unloadQwen(); hot = false;
  const header = { id: `fu${k}`, model, repeat, kind: 'NAT-quality', attempt, startedAtMs: Date.now() };
  const lm = await env.loadModel(model);
  header.loadMs = lm.ms; header.onGpu = lm.onGpu; header.warmMs = await env.warmup(model);
  const res = await env.runBlock({ no: k, mode: 'NAT', model, repeat }, { guard, timeUp: () => false, beforeQuestion, cpu: () => env.cpuPct(), withFps: null, block: { no: k } });
  const b = bad(res.records);
  header.status = res.voided ? `void-${res.voided.kind}-${res.voided.cause ?? ''}` : res.records.length !== nItems ? 'short' : b.notOk > 2 || b.holes > 2 ? 'void-quality' : 'complete';
  Object.assign(header, b, { n: res.records.length, endedAtMs: Date.now(), durMin: +((Date.now() - header.startedAtMs) / 60000).toFixed(1) });
  env.writeBlock(header.id, header, res.records);
  env.log(`${new Date().toISOString()} ${header.id} ${model} r${repeat} a${attempt} ${header.status} n=${header.n} notOk=${b.notOk} holes=${b.holes} load=${lm.ms} onGpu=${lm.onGpu} min=${header.durMin}`);
  return header.status === 'complete';
}

try {
  for (const [i, [model, repeat]] of order.entries()) {
    const k = i + 1, f = path.join(outDir, `fu${k}.json`);
    if (fs.existsSync(f) && J(f).header.status === 'complete') { env.log(`skip fu${k} (complete)`); continue; }
    if (!(await runOnce(k, model, repeat, 1)) && !(await runOnce(k, model, repeat, 2))) env.log(`fu${k} INCONCLUSIVE (voided twice)`);
  }
} finally { await env.stopBonsai(); await env.unloadQwen(); env.stopSampler(); }
env.log(`${new Date().toISOString()} FU DONE`);
process.exit(0);
