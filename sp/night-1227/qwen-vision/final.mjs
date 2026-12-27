// The chosen setting (-c 8192 -ub 512 + projector) with Broadcast and the call: 20 tasks once, 20 text prompts beside today's settings,
// an exact-repeat check at temperature 0, then load-on-demand timing. Numbers only.
import fs from 'node:fs';
import os from 'node:os';
import * as L from './lib.mjs';
import { TASKS } from './tasks.mjs';
import { P, TEXT, ask, warmUp, startCall, stopCall } from './common-call.mjs';
const BEST = { ctx: '8192', extra: ['-ub', '512'] }, NOW = { mmproj: false };
let minRam = 1e12; setInterval(() => { minRam = Math.min(minRam, os.freemem()); }, 250).unref();
const zero = (i) => L.chat({ ...L.cueRuleToUser(TEXT[i].system, TEXT[i].user, P.CUE_RULE), sampling: { ...L.APP_SAMPLING, temperature: 0, top_k: 1, seed: 7, cache_prompt: false } });
await startCall();
const zeroOut = {};
for (const [arm, cfg] of [['now', NOW], ['best', BEST]]) {
  await L.startServer({ ...cfg, tag: `final-${arm}` }); await warmUp(); await L.sleep(3000);
  const s = L.vramSampler(); await L.sleep(3000); const idle = s.take(); minRam = os.freemem(); const ramIdleMB = Math.round(os.freemem() / 1048576);
  for (let i = 0; i < 20; i++) { const { text, ...n } = await ask(i); L.record('final-text.jsonl', { arm, i, id: TEXT[i].id, ...n, chars: text.length, ...L.flags(text) }, `final-text-${arm}-${i}`, text); }
  zeroOut[arm] = []; for (let i = 0; i < 20; i++) zeroOut[arm].push((await zero(i)).text);
  if (arm === 'best') for (const t of TASKS.slice(0, 20)) { const { text, row } = await L.screen(t, P); L.record('final-tasks.jsonl', row, `final-task-${t.id}`, text); console.log(t.id, row.status, row.ttft, row.pass); }
  await L.sleep(400); const busy = s.take(); s.stop();
  const o = { arm, freeIdle: idle.minFree, freeBusy: busy.minFree, ramIdleMB, ramServingMinMB: Math.round(minRam / 1048576) }; L.record('final-mem.jsonl', o); console.log(JSON.stringify(o));
}
console.log('temp0 identical', zeroOut.now.filter((t, i) => t === zeroOut.best[i]).length, '/ 20');
fs.writeFileSync('out/final-zero.json', JSON.stringify(zeroOut.now.map((t, i) => ({ i, same: t === zeroOut.best[i] }))));
// load on demand: today's text server; Google fails; swap to a server with the projector; answer; swap back
for (let k = 0; k < 4; k++) {
  await L.startServer({ ...NOW, tag: 'od-text' }); await warmUp();
  const t0 = Date.now();
  const load = await L.startServer({ ...BEST, tag: 'od-img' });
  const toLoaded = Date.now() - t0;
  const { row } = await L.screen(TASKS[(k * 5) % 20], P);
  const t1 = Date.now();
  await L.startServer({ ...NOW, tag: 'od-back' }); await warmUp();
  const o = { k, toLoadedMs: toLoaded, loadMs: load.loadMs, imgTtft: row.ttft, firstWordMs: toLoaded + row.ttft, answerDoneMs: toLoaded + row.total, textBackMs: Date.now() - t1, pass: row.pass };
  L.record('ondemand.jsonl', o); console.log(JSON.stringify(o));
}
await L.stopServer(); stopCall(); console.log('done'); process.exit(0);
