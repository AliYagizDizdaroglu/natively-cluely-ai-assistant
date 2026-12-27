// q4-1206 speed/memory tally (no grading): reads harness/out/b*.json (this run only) and prints numbers only - never answer text.
// First word = record.ttft (tally-core fwOf: none / failed first attempt = +Infinity = a miss). Deadline = the app's 8,333 ms slot.
// Same block kinds as bq-1204: NAT-quality (natural), ER-quality (early read), speed (COLD + OVL), LOAD (Broadcast on).
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), OUT = path.join(HERE, 'harness', 'out');
const RUN_START = Date.parse('2026-12-06T08:39:32Z');
const blocks = fs.readdirSync(OUT).filter((f) => /^b\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')))
  .filter((b) => b.header.startedAtMs >= RUN_START && b.header.status === 'complete');
const fw = (r) => (r.ttft == null || (r.firstAttempt && r.firstAttempt.status !== 'ok') ? Infinity : r.ttft);
const q = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; };   // nearest rank
const med = (a) => q(a, 0.5);
const f0 = (x) => (x === Infinity ? 'inf' : Number.isFinite(x) ? Math.round(x).toLocaleString('en-US') : '-');
const NAME = { Q: 'Qwen3.8-27B Q3 (Ollama)', B: 'Qwen4-35B-A3B IQ2_XS (llama.cpp)' };
const rows = [];
const add = (label, m, recs) => {
  const f = recs.map(fw), fin = f.filter(Number.isFinite);
  rows.push({ label, model: m, n: recs.length, p50: med(f), p90: q(f, 0.9), miss: f.filter((x) => x > 8333).length,
    tok: med(recs.map((r) => r.tokPerS).filter((x) => x != null)), prompt: med(recs.map((r) => r.promptMs).filter((x) => x != null)),
    hit: recs.filter((r) => r.cacheHit).length, total: med(recs.map((r) => r.total).filter((x) => x != null)), noFW: f.length - fin.length });
};
for (const m of ['Q', 'B']) {
  const mine = blocks.filter((b) => b.header.model === m);
  const all = (kind, mode, b1only) => mine.filter((b) => b.header.kind === kind).flatMap((b) => b.records.filter((r) => (!mode || r.mode === mode) && (!b1only || r.roster === 'b1')));
  add('natural, all 126 x reps', m, all('NAT-quality'));
  add('natural, b1 roster (bq S3)', m, all('NAT-quality', null, true));
  add('early read, all 126', m, all('ER-quality'));
  add('early read, b1 (bq S1)', m, all('ER-quality', null, true));
  add('cold, b1 (bq S2)', m, all('speed', 'COLD', true));
  add('overlap, b1', m, all('speed', 'OVL', true));
  add('with Broadcast (LOAD)', m, all('LOAD'));
}
console.log('| measure | model | n | first word p50 | p90 | > 8,333 ms | no first word | total p50 | prompt ms p50 | cache hits | tok/s p50 |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(`| ${r.label} | ${r.model === 'B' ? 'Qwen4' : 'Qwen3.8'} | ${r.n} | ${f0(r.p50)} | ${f0(r.p90)} | ${r.miss} | ${r.noFW} | ${f0(r.total)} | ${f0(r.prompt)} | ${r.hit} | ${Number.isFinite(r.tok) ? r.tok.toFixed(1) : '-'} |`);
console.log('\n| model | blocks | load ms (min-max) | warm ms p50 | GPU peak - baseline MB (max) | onGpu all | LOAD fps p50 (baseline) | Broadcast effect | words p50 | garbage/lang/runaway/leak/empty | think chars | errors |');
console.log('|---|---|---|---|---|---|---|---|---|---|---|---|');
for (const m of ['Q', 'B']) {
  const mine = blocks.filter((b) => b.header.model === m), H = mine.map((b) => b.header);
  const nonLoad = H.filter((h) => h.kind !== 'LOAD'), lo = H.find((h) => h.kind === 'LOAD');
  const recs = mine.flatMap((b) => b.records), qual = mine.filter((b) => /quality/.test(b.header.kind)).flatMap((b) => b.records);
  const fl = (k) => qual.filter((r) => r.flags?.[k]).length;
  const fps = mine.filter((b) => b.header.kind === 'LOAD').flatMap((b) => b.records.map((r) => r.fps).filter((x) => x != null));
  console.log(`| ${NAME[m]} | ${H.length} | ${f0(Math.min(...H.map((h) => h.loadMs)))}-${f0(Math.max(...H.map((h) => h.loadMs)))} | ${f0(med(H.map((h) => h.warmMs)))} | ${f0(Math.max(...nonLoad.map((h) => h.peakMB - h.baselineMB)))} (LOAD ${lo ? f0(lo.peakMB - lo.baselineMB) : '-'}) | ${H.every((h) => h.onGpu)} | ${fps.length ? med(fps).toFixed(1) : '-'} (${lo?.baselineFps ?? '-'}) | ${lo?.effect ?? '-'} | ${f0(med(qual.map((r) => r.words)))} | ${fl('garbage')}/${fl('language')}/${fl('runaway')}/${fl('leak')}/${fl('empty')} of ${qual.length} | ${recs.reduce((s, r) => s + (r.thinkChars || 0), 0)} | ${H.reduce((s, h) => s + h.errors, 0)} |`);
}
