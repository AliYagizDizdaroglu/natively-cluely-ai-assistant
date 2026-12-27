// bq-1204 overnight runner. usage:  node night.mjs --stop-at 08:30           (the real night; the controller starts it)
//                                  node night.mjs --dry                      (whole runner, fake models, virtual clock, own folder; no GPU)
// Refuses to start unless PREREG.frozen.md matches the frozen SHA256 (recorded in run.log). Starts nothing else: no grader, no app.
// Waits for Wow.exe to exit, then runs preflight and the blocks in PREREG order (lib/runner.mjs). run.log: one numbers-only line per event.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyFrozen, parseStopAt } from './lib/plan.mjs';
import { runNight } from './lib/runner.mjs';
import { loadAppChain } from './lib/app-chain.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d = null) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
export async function main({ dry = process.argv.includes('--dry'), root = HERE, stopAt = arg('--stop-at', '08:30'), dryHours = 9, scn = {} } = {}) {
  const sha = verifyFrozen(path.join(HERE, 'PREREG.frozen.md'));               // throws REFUSED on a different hash
  const rosters = JSON.parse(fs.readFileSync(path.join(HERE, 'data', 'roster.json'), 'utf8'));
  const prompts = Object.fromEntries(['b1', 'h40d', 's50m'].map((r) => [r, JSON.parse(fs.readFileSync(path.join(HERE, 'data', `prompts.${r}.json`), 'utf8'))]));
  const chain = await loadAppChain();
  let env, stop;
  if (dry) { const { makeDryEnv } = await import('./lib/env-dry.mjs'); env = makeDryEnv({ root, rosters, prompts, chain, scn }); stop = env.S.t + dryHours * 3600000; }
  else { const { makeRealEnv } = await import('./lib/env-real.mjs'); stop = parseStopAt(stopAt).getTime(); env = makeRealEnv({ root, rosters, prompts, chain, stopAtMs: stop }); }
  env.log(`${new Date().toISOString()} launch mode=${dry ? 'dry' : 'real'} stopAt=${dry ? 'virtual+' + dryHours + 'h' : stopAt} frozenSha=${sha}`);
  const r = await runNight({ env, stopAt: stop, frozenSha: sha });
  console.log(`NIGHT ${r.status}${r.reason ? ' (' + r.reason + ')' : ''}: ${r.results.filter((x) => x.status === 'complete').length} complete, ${r.results.filter((x) => String(x.status).startsWith('void')).length} voided, ${r.results.filter((x) => x.status === 'partial').length} partial, ${r.results.filter((x) => String(x.status).startsWith('skipped')).length} skipped`);
  return { r, env };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { const { r } = await main(); process.exit(r.status === 'DONE' ? 0 : 1); } catch (e) { console.log(`NIGHT REFUSED/FAILED: ${String(e.message).slice(0, 200)}`); process.exit(2); }
}
