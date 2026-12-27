// bq-1204 AMENDMENT-vision runner (informational, never in the verdict). usage: node vision.mjs --stop-at 08:40 [--dry]
// Refuses unless both projectors in dl-1205v are DONE + sha OK + exact size and the 10 PNGs exist (node vision-render.mjs).
// Writes vision/results.jsonl, vision/summary.json, vision/raw/*.txt (answer text stays in raw/ only), vision/run.log.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseStopAt } from './lib/plan.mjs';
import { runVision } from './lib/vision-run.mjs';
import { visionWindow } from './lib/vision-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d = null) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
export async function main({ dry = process.argv.includes('--dry'), root = HERE, stopAtArg = arg('--stop-at', '08:40') } = {}) {
  const problems = JSON.parse(fs.readFileSync(path.join(HERE, 'coding', 'problems.json'), 'utf8')).problems;
  let env, stopAt;
  if (dry) { const { fakeEnv } = await import('./lib/vision-fake.mjs'); env = fakeEnv(); stopAt = env.S.t + 6 * 3600000; }
  else {
    for (const p of problems) if (!fs.existsSync(path.join(root, 'vision', 'img-app', `${p.id}.jpg`))) throw new Error(`REFUSED: vision/img-app/${p.id}.jpg missing (run node vision-render.mjs)`);
    const w = visionWindow(new Date()); if (!w.ok) throw new Error('REFUSED: vision never starts after 08:30 local');
    const { makeVisionEnv } = await import('./lib/vision-env.mjs'); env = makeVisionEnv({ root }); stopAt = parseStopAt(stopAtArg).getTime();
  }
  const r = await runVision({ env, problems, stopAt });
  console.log(`VISION ${r.status}: ${r.results.length} requests`);
  return r;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const r = await main(); process.exit(r.status === 'DONE' ? 0 : 1); } catch (e) { console.log(`VISION REFUSED/FAILED: ${String(e.message).slice(0, 200)}`); process.exit(2); }
}
