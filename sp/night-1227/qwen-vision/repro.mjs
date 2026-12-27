// Is the text cache lost when the FIRST thing after the warm-up is an image (answered, or aborted early)?
import * as L from './lib.mjs';
import fs from 'node:fs';
import { TASKS } from './tasks.mjs';
const P = L.prompts();
const t = JSON.parse(fs.readFileSync('../../q4-1206/harness/data/prompts.b1.json', 'utf8'));
const [a] = Object.values(t);
const ask = (x) => L.chat({ ...L.cueRuleToUser(P.verbal, x, P.CUE_RULE) });
for (const mode of ['full', 'abort250', 'none']) for (let n = 0; n < 3; n++) {
  await L.startServer({ tag: 'repro' });
  await L.chat({ ...L.cueRuleToUser(P.verbal, 'INTERVIEWER JUST SAID:\nHow would you make a queue consumer idempotent?', P.CUE_RULE), sampling: { ...L.APP_SAMPLING, max_tokens: 1 } });
  if (mode !== 'none') await L.screen(TASKS[n], P, mode === 'abort250' ? { abortAfter: { ms: 250 } } : {});
  const r = await ask(a.user);
  const row = { mode, n, ttft: r.ttft, cacheN: r.cacheN, promptN: r.promptN, status: r.status };
  L.record('repro.jsonl', row); console.log(JSON.stringify(row));
}
await L.stopServer(); process.exit(0);
