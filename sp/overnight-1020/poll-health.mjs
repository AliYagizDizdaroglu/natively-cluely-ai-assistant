// 2026-10-22: health gate before re-arming r3. poll-31.mjs accepted HTTP 200 alone and fired on 134 s / 34 s replies (then 503 again):
// HTTP status is not health. Each round: one tiny call to 3.1-lite LOW and one to 3.5-lite HIGH.
// A round passes when BOTH are 200 AND 3.1 < MAX31 ms AND 3.5 < MAX35 ms. Exit 0 after NEED passing rounds in a row (10 min apart),
// else a round every 15 min; exit 3 at the deadline. Key via --env-file, header only, never printed. Appends to poll-health.log.
import fs from 'node:fs';
const KEY = process.env.GEMINI_API_KEY;
if (!KEY) { console.error('GEMINI_API_KEY is not set'); process.exit(2); }
const DEADLINE = new Date(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '2026-10-22T23:00:00+03:00').getTime();
const MAX31 = 5000, MAX35 = 6000, NEED = 3;
const LOG = new URL('./poll-health.log', import.meta.url);
const log = (s) => { const l = `${new Date().toISOString()} ${s}`; console.log(l); fs.appendFileSync(LOG, l + '\n'); };
async function probe(model, level) {
  const t0 = Date.now();
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY }, signal: AbortSignal.timeout(60000),
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'In one sentence: what is a Docker image?' }] }], generationConfig: { thinkingConfig: { thinkingLevel: level } } }) });
    const j = await r.json();
    return { ok: r.ok, ms: Date.now() - t0, note: r.ok ? '' : (j?.error?.status ?? '') };
  } catch (e) { return { ok: false, ms: Date.now() - t0, note: e.name }; }
}
// self-check of the pass rule on known cases (calibration: the 14:40/14:45 replies must FAIL, a normal pair must PASS)
// --only35 (user 2026-10-23 04:28: "Run anyway if 3.5 is healthy"): 3.1 is polled and logged, never gated.
const ONLY35 = process.argv.includes('--only35');
const pass = ONLY35 ? (a, b) => b.ok && b.ms < MAX35 : (a, b) => a.ok && b.ok && a.ms < MAX31 && b.ms < MAX35;
const calOk = ONLY35
  ? pass({ ok: false, ms: 1005 }, { ok: true, ms: 1883 }) && pass({ ok: true, ms: 29679 }, { ok: true, ms: 1712 }) && !pass({ ok: true, ms: 1200 }, { ok: true, ms: 7612 }) && !pass({ ok: true, ms: 1200 }, { ok: false, ms: 900 })
  : !(pass({ ok: true, ms: 134412 }, { ok: true, ms: 1754 }) || pass({ ok: true, ms: 34138 }, { ok: true, ms: 1754 }) || pass({ ok: false, ms: 867 }, { ok: true, ms: 1754 }) || !pass({ ok: true, ms: 1200 }, { ok: true, ms: 1754 }));
if (!calOk) { log('CAL FAILED'); process.exit(2); }
log(ONLY35 ? 'CAL OK only35 (3.1 503/29.7 s + 3.5 1.7-1.9 s pass; 3.5 7.6 s or error fail)' : 'CAL OK (134 s / 34 s / 503 fail, 1.2 s + 1.75 s pass)');
let streak = 0;
for (;;) {
  const a = await probe('gemini-3.1-flash-lite', 'low');
  const b = await probe('gemini-3.5-flash-lite', 'high');
  streak = pass(a, b) ? streak + 1 : 0;
  log(`3.1 ${a.ok ? 200 : 'ERR ' + a.note} ${a.ms} ms | 3.5 ${b.ok ? 200 : 'ERR ' + b.note} ${b.ms} ms | streak ${streak}/${NEED}`);
  if (streak >= NEED) { log('HEALTHY'); process.exit(0); }
  const wait = streak > 0 ? 10 * 60e3 : 15 * 60e3;
  if (Date.now() + wait > DEADLINE) { log('DEADLINE: not healthy'); process.exit(3); }
  await new Promise((res) => setTimeout(res, wait));
}
