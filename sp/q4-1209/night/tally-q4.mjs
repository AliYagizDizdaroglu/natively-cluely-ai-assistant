// q4-1209 night S5 tally (PREREG rev1.1 S5): pure decision over files already on disk. Never runs a model, never partial: a missing / unreadable verdict, a
// verdict for an id that is not in its file, or answers that do not add up REFUSE with a message (exit non-zero from main).
// Per GSQ arm (gate PASS): eligible = all 6 runs complete, 0 holes (empty after the guard), 0 hang/error records, fit held (every run's VRAM peak
// <= 15,360 MiB, no fitNotHeld), first-word p90 <= 8,333 ms (guard fire = +Infinity). Rule 1: W_G <= W_38 + 2 and A_G >= A_38 - 13. W_G - W_38 of 3-4 on an
// eligible arm = KEEP (grey zone). Rule 3 (both qualify): |dW| >= 5 fewer wrong; else |dA| >= 13 more acceptable; else first-word p50 gap >= 100 ms lower;
// else the lower gate VRAM peak. Outcome: REPLACE <arm> | KEEP | INCONCLUSIVE. Eye contact per run, per gate and per S1 unit is printed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { S5, GATE_MAX_MIB, FIT_MARGINAL_MIB, ANSWERS_PER_ARM, RUN_SPEC } from './config.mjs';
import { classOf, median, pct } from './harness.mjs';
import { fwOf, isHole, readJson } from './common.mjs';

const G_ARMS = ['g2', 'g3'];
const refuse = (m) => { throw new Error(`REFUSED: ${m}`); };
const fmt = (x) => (x === Infinity ? 'Inf' : Number.isFinite(x) ? String(Math.round(x)) : 'n/a');

function validate(key, verdicts) {
  for (const [tag, items] of Object.entries(key)) {
    const v = verdicts?.[tag];
    if (!v || typeof v !== 'object') refuse(`no verdict file for tag ${tag}`);
    for (const id of Object.keys(items)) {
      if (!(id in v)) refuse(`missing verdict for ${tag}/${id}`);
      const c = Number(v[id]?.correctness), o = Number(v[id]?.on_topic);
      if (![0, 1, 2].includes(c) || ![0, 1, 2].includes(o)) refuse(`unreadable verdict for ${tag}/${id}`);
    }
    for (const id of Object.keys(v)) if (!(id in items)) refuse(`verdict for ${tag}/${id}: the id is not in that file`);
  }
}

// PREREG amendment 3: a G run's own VRAM peak = max memMB over gpu samples in [startedAtMs, endedAtMs] AFTER the first sample at or below baseline + 1,024
// (the previous arm's model is gone). No such sample -> the full-window peak and handoffSeen false. Linear scan per run; gpu.jsonl is read once by the caller.
const HANDOFF_GONE_MIB = 1024;
export function ownPeak(samples, { startedAtMs, endedAtMs }, baselineMiB) {
  if (!Number.isFinite(baselineMiB)) refuse('ownPeak: S0 has no GPU baseline (record.gpuMiB)');
  const win = samples.filter((x) => x.t >= startedAtMs && x.t <= endedAtMs).sort((x, y) => x.t - y.t);
  if (!win.length) refuse(`ownPeak: no gpu sample in window ${startedAtMs}..${endedAtMs}`);
  const i = win.findIndex((x) => x.memMB <= baselineMiB + HANDOFF_GONE_MIB);
  if (i < 0) return { peakMiB: Math.max(...win.map((x) => x.memMB)), handoffSeen: false };
  const after = win.slice(i + 1);
  return { peakMiB: after.length ? Math.max(...after.map((x) => x.memMB)) : win[i].memMB, handoffSeen: true };
}

function armStats(arm, { key, verdicts, runs, gpu, baselineMiB }) {
  const mine = Object.values(runs ?? {}).filter((r) => r?.header?.arm === arm);
  const complete = mine.filter((r) => r.header.status === 'complete');
  const records = complete.flatMap((r) => r.records.map((x) => ({ ...x, runId: r.header.id })));
  const fw = records.map(fwOf), holes = records.filter(isHole).length;
  const hangErr = records.filter((x) => x.status === 'hang' || x.status === 'error').length;
  const s = { arm, runs: mine.length, completeRuns: complete.length, expectedRuns: Object.keys(RUN_SPEC).length, answers: 0, W: 0, A: 0, K: 0, H: holes, hangErr,
    guardFires: complete.reduce((a, r) => a + (r.header.guardFires ?? 0), 0), fwP50: records.length ? median(fw) : NaN, fwP90: records.length ? pct(fw, 0.9) : NaN, records: records.length, repeatWrong: [] };
  const seen = {};
  for (const [tag, items] of Object.entries(key ?? {})) {
    for (const [id, meta] of Object.entries(items)) {
      if (meta.arm !== arm) continue;
      const v = verdicts[tag][id], c = classOf({ correctness: Number(v.correctness), on_topic: Number(v.on_topic) }); s[c === 'w' ? 'W' : c === 'g' ? 'A' : 'K']++;   // scores coerced like gates.mjs buildFile (review 5)
      if (c === 'w') (seen[id] ??= new Set()).add(meta.run);
    }
  }
  s.repeatWrong = Object.entries(seen).filter(([, v]) => v.size >= 2).map(([id]) => id).sort();
  s.answers = s.W + s.A + s.K + s.H;
  if (s.answers !== s.records) refuse(`${arm}: ${s.W + s.A + s.K} graded + ${s.H} holes = ${s.answers} answers, but its complete runs hold ${s.records} records`);
  if (s.completeRuns === s.expectedRuns && s.answers !== ANSWERS_PER_ARM) refuse(`${arm}: ${s.answers} answers, expected ${ANSWERS_PER_ARM}`);
  // G arms with gpu samples: the recomputed own peak only (the runtime header peak is printed for audit); q38, or no samples supplied: the header peak as before
  s.ownPeaks = {}; s.handoffNotSeen = [];
  if (gpu && arm !== 'q38') for (const r of complete) {
    const o = ownPeak(gpu, r.header, baselineMiB); s.ownPeaks[r.header.id] = { ...o, headerPeakMiB: r.header.gpuPeakMiB ?? null };
    if (!o.handoffSeen) s.handoffNotSeen.push(r.header.id);
  }
  const own = Object.values(s.ownPeaks).map((o) => o.peakMiB);
  const peaks = own.length ? own : complete.map((r) => r.header.gpuPeakMiB).filter(Number.isFinite);
  s.vramPeakMiB = peaks.length ? Math.max(...peaks) : null;
  s.peakOver = (own.length ? false : mine.some((r) => r.header.peakOver)) || (s.vramPeakMiB ?? 0) > GATE_MAX_MIB;
  s.fitNotHeld = mine.some((r) => r.header.fitNotHeld);
  s.headroomMiB = s.vramPeakMiB == null ? null : GATE_MAX_MIB - s.vramPeakMiB;
  s.fitMarginal = s.headroomMiB != null && s.headroomMiB < FIT_MARGINAL_MIB;
  s.complete = s.completeRuns === s.expectedRuns;
  return s;
}

export function tallyQ4({ all, key, verdicts, runs, gates, s1, s0, gpu }) {
  const g = (a) => gates?.[a] ?? { verdict: 'INCONCLUSIVE', reasons: ['no gate file'] };
  const out = { arms: {}, gates, s0, s1, runs: [], outcome: null };
  const passed = G_ARMS.filter((a) => g(a).verdict === 'PASS');
  if (s0?.status === 'STOP') { out.outcome = { verdict: 'INCONCLUSIVE', grey: [], why: `S0 preflight STOP: ${(s0.reasons ?? []).join('; ')}` }; return out; }
  if (!passed.length) {
    const anyInc = G_ARMS.some((a) => g(a).verdict !== 'FAIL');
    for (const a of G_ARMS) out.arms[a] = { arm: a, state: g(a).verdict === 'FAIL' ? 'GATE-FAIL' : 'GATE-INCONCLUSIVE', reasons: g(a).reasons ?? [] };
    out.outcome = anyInc ? { verdict: 'INCONCLUSIVE', grey: [], why: 'no GSQ arm passed its gate and at least one gate is INCONCLUSIVE' } : { verdict: 'KEEP', grey: [], why: 'both fit gates FAIL (Qwen3.8 never ran in S3)' };
    return out;
  }
  if (!key || !verdicts) refuse('a gate passed but there is no blind key / verdicts');
  validate(key, verdicts);
  const q = armStats('q38', { key, verdicts, runs }); q.state = q.complete ? 'BASELINE' : 'INCONCLUSIVE'; q.reasons = q.complete ? [] : [`only ${q.completeRuns}/${q.expectedRuns} runs complete`];
  out.arms.q38 = q;
  for (const a of G_ARMS) {
    if (!passed.includes(a)) { out.arms[a] = { arm: a, state: g(a).verdict === 'FAIL' ? 'GATE-FAIL' : 'GATE-INCONCLUSIVE', reasons: g(a).reasons ?? [] }; continue; }
    const s = armStats(a, { key, verdicts, runs, gpu, baselineMiB: s0?.record?.gpuMiB }), hard = [], soft = [], rule = [];
    if (s.H > 0) hard.push(`${s.H} hole(s) (empty after the guard)`);
    if (s.hangErr > 0) hard.push(`${s.hangErr} hang/error record(s) survived the retry`);
    if (s.peakOver || s.fitNotHeld) hard.push(s.fitNotHeld ? 'fit not held (load check onGpu false twice)' : `VRAM peak ${s.vramPeakMiB} MiB > ${GATE_MAX_MIB}`);
    if (!s.complete && s.W > q.W + S5.wrongMargin && q.complete) hard.push(`wrong ${s.W} already above ${q.W}+${S5.wrongMargin} on ${s.completeRuns} runs`);
    if (s.complete) {
      if (!(s.fwP90 <= S5.deadlineMs)) soft.push(`first-word p90 ${fmt(s.fwP90)} ms > ${S5.deadlineMs}`);
      if (q.complete) {
        if (s.W > q.W + S5.wrongMargin) rule.push(`wrong ${s.W} > ${q.W}+${S5.wrongMargin}`);
        if (s.A < q.A - S5.accMargin) rule.push(`acceptable ${s.A} < ${q.A}-${S5.accMargin}`);
      }
    }
    const inelig = [...hard, ...soft];
    s.reasons = [...inelig, ...rule];
    s.eligible = s.complete && inelig.length === 0;
    s.state = inelig.length ? 'INELIGIBLE' : !s.complete || !q.complete ? 'INCONCLUSIVE' : rule.length ? 'FAILS' : 'QUALIFIES';
    if (!s.complete && !inelig.length) s.reasons.push(`only ${s.completeRuns}/${s.expectedRuns} runs complete`);
    s.gatePeakMiB = g(a).peakMiB ?? null;
    s.grey = s.eligible && q.complete && s.W - q.W >= S5.wrongMargin + 1 && s.W - q.W <= S5.greyWrongMax;
    out.arms[a] = s;
  }
  out.runs = Object.values(runs ?? {}).map((r) => r.header).filter(Boolean).sort((x, y) => String(x.id).localeCompare(String(y.id)));
  const arms = G_ARMS.map((a) => out.arms[a]), qual = arms.filter((s) => s.state === 'QUALIFIES'), grey = arms.filter((s) => s.grey).map((s) => s.arm);
  if (!q.complete) out.outcome = { verdict: 'INCONCLUSIVE', grey, why: `Qwen3.8 baseline incomplete (${q.completeRuns}/${q.expectedRuns} runs)` };
  else if (qual.length) { const w = qual.length === 1 ? { s: qual[0], by: 'only qualifier' } : pair(qual[0], qual[1]); out.outcome = { verdict: `REPLACE ${w.s.arm}`, grey, winner: w.s.arm, by: w.by, why: `${w.s.arm} qualifies (${w.by})` }; }
  else if (arms.some((s) => s.state === 'INCONCLUSIVE' || s.state === 'GATE-INCONCLUSIVE')) out.outcome = { verdict: 'INCONCLUSIVE', grey, why: 'a GSQ arm has no final result and none qualifies' };
  else out.outcome = { verdict: 'KEEP', grey, why: arms.filter((s) => s.reasons?.length).map((s) => `${s.arm}: ${s.reasons.join(', ')}`).join('; ') || 'no GSQ arm qualifies' };
  return out;
}

// rule 3, in order; the last resort is the lower gate VRAM peak (g2 on an exact tie)
function pair(a, b) {
  if (Math.abs(a.W - b.W) >= S5.pairWrongBand) return { s: a.W < b.W ? a : b, by: `fewer wrong by ${Math.abs(a.W - b.W)}` };
  if (Math.abs(a.A - b.A) >= S5.pairAccBand) return { s: a.A > b.A ? a : b, by: `more acceptable by ${Math.abs(a.A - b.A)}` };
  if (Math.abs(a.fwP50 - b.fwP50) >= S5.pairP50Band) return { s: a.fwP50 < b.fwP50 ? a : b, by: `first-word p50 ${Math.abs(Math.round(a.fwP50 - b.fwP50))} ms lower` };
  const pk = (s) => s.gatePeakMiB ?? s.vramPeakMiB ?? Infinity;
  return { s: pk(b) < pk(a) ? b : a, by: 'lower gate VRAM peak' };
}

export function formatTally(t) {
  const L = [], o = t.outcome, own = (id) => { const x = t.arms?.[G_ARMS.find((a) => t.arms?.[a]?.ownPeaks?.[id])]?.ownPeaks?.[id]; return x ? ` (runtime header; audit only) own ${x.peakMiB}${x.handoffSeen ? '' : ' [handoff not seen]'}` : ''; }, eye = (h) => `eye ${h?.eye?.start?.state ?? '?'}/${h?.eye?.end ?? '?'}`;
  L.push('q4-1209 night tally (PREREG rev1.1)');
  if (t.s0) L.push(`S0: ${t.s0.status}${t.s0.reasons?.length ? ' - ' + t.s0.reasons.join('; ') : ''}`);
  for (const a of G_ARMS) { const x = t.gates?.[a]; if (x) L.push(`gate ${a}: ${x.verdict} peak ${x.peakMiB ?? 'n/a'} MiB rise ${x.riseMiB ?? 'n/a'} eye contact ${x.eye?.start?.state ?? '?'}/${x.eye?.end ?? x.effectState ?? '?'}${x.reasons?.length ? ' - ' + x.reasons.join('; ') : ''}`); }
  const s1 = t.s1;
  if (s1) {
    L.push('', 'S1 RAM test');
    for (const [n, u] of Object.entries(s1.units ?? {})) L.push(`  ${n}: ${u.status} sysCost ${u.sysCost ?? u.cost ?? 'n/a'} MB procCost ${u.procCost ?? 'n/a'} MB fwP50 ${fmt(u.fwP50)} ms tok/s ${u.tpsMean != null ? (+u.tpsMean).toFixed(1) : 'n/a'} load ${u.loadMs ?? 'n/a'} ms allOk ${u.allOk} onGpu ${u.onGpu} ramValid ${u.ramValid} eye contact ${u.eye?.start?.state ?? '?'}/${u.eye?.end ?? '?'}`);
    L.push(`  RAM VERDICT: F* = ${s1.chosen ?? 'R0'}${s1.concernOpen ? ' - the RAM concern stays open (no flag set cleared the bar)' : ' - flags cut RAM by the required margin'}${s1.unstable ? ' (RAM metric unstable)' : ''}${s1.pressureOutcome ? '; pressure: ' + s1.pressureOutcome : ''}`);
    for (const n of s1.notes ?? []) L.push(`  note: ${n}`);
  }
  const q = t.arms?.q38;
  L.push('', 'S3 arms');
  for (const a of ['q38', ...G_ARMS]) {
    const s = t.arms?.[a]; if (!s) continue;
    if (s.W === undefined) { L.push(`  ${a}: ${s.state}${s.reasons?.length ? ' - ' + s.reasons.join('; ') : ''}`); continue; }
    L.push(`  ${a}: ${s.state} answers ${s.answers} W ${s.W} A ${s.A} K ${s.K} holes ${s.H} hang/error ${s.hangErr} guard fires ${s.guardFires} first-word p50 ${fmt(s.fwP50)} p90 ${fmt(s.fwP90)} ms VRAM peak ${s.vramPeakMiB ?? 'n/a'} MiB${s.fitMarginal ? ' (fit marginal: headroom ' + s.headroomMiB + ' MiB < ' + FIT_MARGINAL_MIB + ')' : ''}${s.reasons?.length ? ' - ' + s.reasons.join('; ') : ''}`);
    if (s.handoffNotSeen?.length) L.push(`     handoff not seen (peak = full-window peak): ${s.handoffNotSeen.join(' ')}`);
    if (s.repeatWrong?.length) L.push(`     wrong in >= 2 runs: ${s.repeatWrong.join(' ')}`);
    if (a !== 'q38' && q?.W !== undefined && s.W !== undefined) {
      const dw = s.W - q.W, da = s.A - q.A;
      L.push(`     W diff ${dw >= 0 ? '+' : ''}${dw} vs q38 (${Math.abs(dw) <= S5.noiseWrong ? 'within' : 'outside'} noise band ${S5.noiseWrong}); A diff ${da >= 0 ? '+' : ''}${da} (${Math.abs(da) <= S5.noiseAcc ? 'within' : 'outside'} noise band ${S5.noiseAcc})`);
    }
  }
  if (t.runs?.length) { L.push('', 'runs (eye contact start/end)'); for (const h of t.runs) L.push(`  ${h.id} ${h.status} attempt ${h.attempt ?? '-'} ${eye(h)} guard fires ${h.guardFires ?? '-'} VRAM peak ${h.gpuPeakMiB ?? 'n/a'}${own(h.id)}`); }
  L.push('');
  const greyTxt = o.grey?.length ? ` (grey zone: ${o.grey.join(', ')} W 3-4 above q38; not a replacement)` : '';
  L.push(`OUTCOME: ${o.verdict}${o.verdict === 'KEEP' ? greyTxt : ''} - ${o.why}`);
  if (o.verdict.startsWith('REPLACE')) {
    const w = t.arms[o.winner];
    if (w.guardFires > 0) L.push(`  note: the guard fired ${w.guardFires} time(s) in ${o.winner}; the app needs an equivalent retry before this replacement is real`);
    if (w.fitMarginal) L.push(`  note: fit marginal for ${o.winner}`);
    if (o.grey?.length) L.push(`  note: also grey zone: ${o.grey.join(', ')}`);
  }
  return L.join('\n');
}

// everything the tally reads comes from disk: out/ (runs, gates, s0, s1), blind/KEY.json, grade/verdicts/*.json
export function tallyFromDisk(root, outDir = path.join(root, 'out')) {
  const runs = {}; for (const f of fs.readdirSync(outDir)) if (/^(q38|g2|g3)-(fu\d|full\d)\.json$/.test(f)) { const j = readJson(path.join(outDir, f)); if (j) runs[j.header.id] = j; }
  const verdicts = {}, vd = path.join(root, 'grade', 'verdicts');
  if (fs.existsSync(vd)) for (const f of fs.readdirSync(vd)) if (f.endsWith('.json')) verdicts[f.slice(0, -5)] = readJson(path.join(vd, f));
  const gpuFile = path.join(outDir, 'gpu.jsonl');
  const gpu = fs.existsSync(gpuFile) ? fs.readFileSync(gpuFile, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter((x) => x && Number.isFinite(x.t) && Number.isFinite(x.memMB)) : null;
  const t = tallyQ4({ all: null, gpu, key: readJson(path.join(root, 'blind', 'KEY.json')), verdicts, runs, gates: { g2: readJson(path.join(outDir, 'gate-g2.json')), g3: readJson(path.join(outDir, 'gate-g3.json')) }, s1: readJson(path.join(outDir, 's1.json')), s0: readJson(path.join(outDir, 's0.json')) });
  const txt = formatTally(t); fs.writeFileSync(path.join(root, 'TALLY.txt'), txt);
  return { tally: t, text: txt };
}

// main: node tally-q4.mjs [outDir]  (default night/out; blind/, grade/ and TALLY.txt live in night/); exits 1 on REFUSED
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.dirname(fileURLToPath(import.meta.url));
  try { console.log(tallyFromDisk(root, path.resolve(process.argv[2] ?? path.join(root, 'out'))).text); } catch (e) { console.error(String(e.message)); process.exit(1); }
}
