// q4-1207 night: tally of arm G (PREREG-gsq steps 5 and 6; adapted from fu/tally-fu.mjs). Prints numbers and ids only.
//   Step 5: WG = G's wrong answers over the 124 follow-up answers (31 x 4 runs); PASS if WG <= W38 + 4.
//           W38 is read by RUNNING fu/tally-fu.mjs (its KEY and verdicts) and parsing its Qwen38 line: the classification is not duplicated here.
//           If that tally refuses (fu not graded yet), step 5 is INCOMPLETE and step 6 can never be CANDIDATE.
//   Step 6: CANDIDATE when ALL hold: (a) step 5 PASS; (b) wrong over the 2 full runs <= 10; (c) mean acceptable >= 78.0;
//           (d) every full-run request is ok after its retry AND the first-word p90 over those NAT records <= 8333 ms.
// Refuses (throws REFUSED) unless the KEY has the 14 expected files, every file has verdicts, no answered id lacks a verdict, and the counts add up.
// Writes tally-g.out.txt and tally-g.json. usage: node tally-g.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildFile } from 'file:///C:/Users/sotka/OneDrive/Masa%C3%BCst%C3%BC/natively-lab/sp/q4-1206/harness/lib/gates.mjs';
import { p90, median } from 'file:///C:/Users/sotka/OneDrive/Masa%C3%BCst%C3%BC/natively-lab/sp/q4-1206/harness/lib/stats.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const H = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1206/harness';
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
export const RULES = { w38Margin: 4, maxWrong: 10, minMeanAcceptable: 78.0, deadlineMs: 8333, noiseBand: 8 };
const FU_REPEATS = [1, 2, 3, 4], FULL_REPEATS = [1, 3], FU_RR = ['h40d', 's50m'], FULL_RR = ['b1', 'h40d', 's50m'];

// as q4-1206 tally-core: no first word (or a first attempt that was not ok) = +Infinity, never dropped
export const fwOf = (r) => (r.ttft == null || (r.firstAttempt && r.firstAttempt.status !== 'ok') ? Infinity : r.ttft);

export function decideStep5({ wg, w38, reason }, rules = RULES) {
  if (w38 == null) return { state: 'INCOMPLETE', wg, w38: null, reason: reason ?? 'no W38' };
  const limit = w38 + rules.w38Margin;
  return { state: wg <= limit ? 'PASS' : 'FAIL', wg, w38, limit, margin: limit - wg };
}

export function decideStep6({ step5State, wrong, meanAcc, allOk, fwP90 }, rules = RULES) {
  const conds = {
    a: step5State === 'PASS' ? 'PASS' : step5State === 'INCOMPLETE' ? 'INCOMPLETE' : 'FAIL',
    b: wrong <= rules.maxWrong ? 'PASS' : 'FAIL',
    c: meanAcc >= rules.minMeanAcceptable ? 'PASS' : 'FAIL',
    d: allOk && fwP90 <= rules.deadlineMs ? 'PASS' : 'FAIL',
  };
  const failing = Object.entries(conds).filter(([, s]) => s === 'FAIL').map(([k]) => k), inc = conds.a === 'INCOMPLETE';
  const verdict = failing.length ? `NOT A CANDIDATE (failing: ${failing.join(', ')}${inc ? '; a incomplete' : ''})` : inc ? 'INCOMPLETE (a: step 5 has no W38)' : 'CANDIDATE';
  return { verdict, conds };
}

// W38 = the Qwen38 line of fu/tally-fu.mjs. A refusing tally -> { w38: null, reason }; a tally that succeeds but prints no such line is a bug: throw.
export function getW38({ run = (exe, args) => spawnSync(exe, args, { encoding: 'utf8', timeout: 120000 }), script = path.join(HERE, '..', 'fu', 'tally-fu.mjs') } = {}) {
  const r = run(process.execPath, [script]);
  if (r.status !== 0) {
    const lines = String(r.stderr ?? '').split(/\r?\n/);
    return { w38: null, reason: String(lines.find((l) => /REFUSED/.test(l)) ?? lines.find((l) => /^\w*Error/.test(l)) ?? `exit ${r.status}`).replace(/^Error:\s*/, '').slice(0, 300) };
  }
  const m = /^Qwen38:.*?\bwrong (\d+)\b/m.exec(String(r.stdout ?? ''));
  if (!m) throw new Error('could not read W38 from the tally-fu output (no "Qwen38: ... wrong N" line)');
  return { w38: Number(m[1]) };
}

const blockStats = (recs) => {
  const fw = recs.map(fwOf), tps = recs.map((r) => r.tokPerS).filter(Number.isFinite), w = recs.map((r) => r.words).filter(Number.isFinite);
  return { n: recs.length, notOk: recs.filter((r) => r.status !== 'ok').length, fwP50: median(fw), fwP90: p90(fw), tokPerSMedian: tps.length ? median(tps) : null, wordsMean: w.length ? +(w.reduce((a, b) => a + b, 0) / w.length).toFixed(1) : null, wordsMedian: w.length ? median(w) : null };
};

export function tallyG({ all, key, verdicts, blocks, gate0 = null, w38, rules = RULES, fuN = 31, fullN = 126 }) {
  const nKey = Object.keys(key).length;
  if (nKey !== FU_REPEATS.length * FU_RR.length + FULL_REPEATS.length * FULL_RR.length) throw new Error(`REFUSED: KEY has ${nKey} files, expected 14`);
  for (const [set, reps, rr] of [['fu', FU_REPEATS, FU_RR], ['full', FULL_REPEATS, FULL_RR]]) for (const repeat of reps) for (const roster of rr) {
    const n = Object.values(key).filter((e) => e.set === set && e.model === 'B' && e.repeat === repeat && e.roster === roster).length;
    if (n !== 1) throw new Error(`REFUSED: KEY has ${n} files for ${set} r${repeat} ${roster}, expected 1`);
  }
  const fu = { runs: {}, answers: 0, wrong: 0, wrongIds: [], holes: 0 }, fullRuns = {};
  for (const [tag, e] of Object.entries(key)) {
    if (!verdicts[tag]) throw new Error(`REFUSED (INCOMPLETE): no verdicts for ${tag}`);
    const holes = new Set(e.holes ?? []), want = all[e.roster].ids.filter((id) => e.set === 'full' || /F$/.test(id));
    const { classes, missing } = buildFile({ ...all[e.roster], ids: want.filter((id) => !holes.has(id)) }, verdicts[tag]);
    const miss = Object.keys(missing ?? {}); if (miss.length) throw new Error(`REFUSED (INCOMPLETE): ${tag} has no verdict for ${miss.join(' ')}`);
    if (Object.keys(classes).length + holes.size !== want.length) throw new Error(`REFUSED: ${tag} does not account for every id`);
    const c = { acceptable: 0, weak: 0, wrong: 0, hole: holes.size, wrongIds: [] };
    for (const [id, k] of Object.entries(classes)) { if (k === 'g') c.acceptable++; else if (k === 'k') c.weak++; else { c.wrong++; c.wrongIds.push(`${id}@r${e.repeat}`); } }
    const into = e.set === 'fu' ? (fu.runs[e.repeat] ??= { repeat: e.repeat, block: e.block, acceptable: 0, weak: 0, wrong: 0, hole: 0, wrongIds: [] }) : (fullRuns[e.repeat] ??= { repeat: e.repeat, block: e.block, acceptable: 0, weak: 0, wrong: 0, hole: 0, wrongIds: [], byRoster: {} });
    for (const f of ['acceptable', 'weak', 'wrong', 'hole']) into[f] += c[f];
    into.wrongIds.push(...c.wrongIds); if (e.set === 'full') into.byRoster[e.roster] = { n: want.length, acceptable: c.acceptable, weak: c.weak, wrong: c.wrong, hole: c.hole };
    if (e.set === 'fu') fu.answers += want.length;
  }
  if (fu.answers !== fuN * FU_REPEATS.length) throw new Error(`REFUSED: ${fu.answers} follow-up answers accounted for, expected ${fuN * FU_REPEATS.length}`);
  const fuRuns = FU_REPEATS.map((r) => fu.runs[r]); fu.wrong = fuRuns.reduce((a, r) => a + r.wrong, 0); fu.holes = fuRuns.reduce((a, r) => a + r.hole, 0); fu.wrongIds = fuRuns.flatMap((r) => r.wrongIds);
  fu.runs = fuRuns;

  // block records: the NAT records the first-word rule and the reported numbers read
  const recsOf = (id, n) => { const b = blocks[id]; if (!b) throw new Error(`REFUSED: block ${id} not given`); if (b.records.length !== n) throw new Error(`REFUSED: ${id} has ${b.records.length} records, expected ${n}`); return b.records; };
  for (const r of fuRuns) r.stats = { ...blockStats(recsOf(r.block, fuN)), loadMs: blocks[r.block].header?.loadMs ?? null };
  const runs = FULL_REPEATS.map((r) => fullRuns[r]);
  for (const r of runs) r.stats = { ...blockStats(recsOf(r.block, fullN)), loadMs: blocks[r.block].header?.loadMs ?? null };
  const fullRecs = runs.flatMap((r) => blocks[r.block].records), fw = fullRecs.map(fwOf);
  const full = { runs, wrong: runs.reduce((a, r) => a + r.wrong, 0), meanAcceptable: runs.reduce((a, r) => a + r.acceptable, 0) / runs.length, allOk: fullRecs.every((r) => r.status === 'ok'), notOk: fullRecs.filter((r) => r.status !== 'ok').length, fwP50: median(fw), fwP90: p90(fw), n: fullRecs.length };

  const step5 = decideStep5({ wg: fu.wrong, w38: w38?.w38 ?? null, reason: w38?.reason }, rules);
  const step6 = decideStep6({ step5State: step5.state, wrong: full.wrong, meanAcc: full.meanAcceptable, allOk: full.allOk, fwP90: full.fwP90 }, rules);
  const margins = { step5: step5.margin ?? null, b: rules.maxWrong - full.wrong, c: +(full.meanAcceptable - rules.minMeanAcceptable).toFixed(2) };
  return { rules, step5, step6, fu, full, margins, gate0 };
}

export function formatTally(t) {
  const L = [], f = (x) => (x === Infinity ? 'Infinity' : x == null ? 'n/a' : String(x)), row = (r) => `acceptable ${r.acceptable}  weak ${r.weak}  wrong ${r.wrong}  holes ${r.hole}`;
  const noise = (m) => (m != null && Math.abs(m) < t.rules.noiseBand ? ' (within batch noise: step 6 is graded in a different batch than the 7 Dec numbers)' : '');
  L.push('STEP 5 (follow-ups, 31 x 4 runs of G)');
  for (const r of t.fu.runs) L.push(`  g-fu r${r.repeat}: ${row(r)}`);
  L.push(`  G wrong ${t.fu.wrong} over ${t.fu.answers} answers, holes ${t.fu.holes}, wrong+holes ${t.fu.wrong + t.fu.holes}; wrong ids: ${t.fu.wrongIds.sort().join(' ') || 'none'}`);
  L.push(`  RULE: WG ${t.step5.wg} <= W38 ${f(t.step5.w38)} + ${t.rules.w38Margin}${t.step5.limit != null ? ` = ${t.step5.limit}` : ''} ? ${t.step5.state}${t.step5.reason ? ` (${t.step5.reason})` : ''} (different grading batches (G graded tonight vs Qwen3.8 in the fu batch); batch drift up to ${t.rules.noiseBand} is larger than the +${t.rules.w38Margin} margin)`);
  L.push('', 'STEP 6 (all 126 x 2 runs of G, NAT)');
  for (const r of t.full.runs) { L.push(`  g-full r${r.repeat}: ${row(r)}`); for (const [ro, c] of Object.entries(r.byRoster)) L.push(`      ${ro.padEnd(5)} n ${c.n}: ${row(c)}`); }
  L.push(`  (a) step 5 ${t.step6.conds.a}`);
  L.push(`  (b) wrong over 2 runs ${t.full.wrong} <= ${t.rules.maxWrong} ? ${t.step6.conds.b}${noise(t.margins.b)}`);
  L.push(`  (c) mean acceptable ${t.full.meanAcceptable.toFixed(1)} >= ${t.rules.minMeanAcceptable.toFixed(1)} ? ${t.step6.conds.c}${noise(t.margins.c)}`);
  L.push(`  (d) requests not ok ${t.full.notOk} of ${t.full.n}; first word p90 ${f(t.full.fwP90)} ms <= ${t.rules.deadlineMs} ? ${t.step6.conds.d}`);
  L.push(`  VERDICT: ${t.step6.verdict}`, '', 'REPORTED ONLY (not deciding)');
  const all = [...t.fu.runs, ...t.full.runs];
  L.push(`  first word p50/p90 ms (NAT): full ${f(t.full.fwP50)}/${f(t.full.fwP90)}; per run ${all.map((r) => `${r.block} ${f(r.stats.fwP50)}/${f(r.stats.fwP90)}`).join(', ')}`);
  L.push(`  tokens/s median per run: ${all.map((r) => `${r.block} ${f(r.stats.tokPerSMedian)}`).join(', ')}`);
  L.push(`  load time ms per run: ${all.map((r) => `${r.block} ${f(r.stats.loadMs)}`).join(', ')}`);
  L.push(`  answer length (words) mean/median per run: ${all.map((r) => `${r.block} ${f(r.stats.wordsMean)}/${f(r.stats.wordsMedian)}`).join(', ')}`);
  L.push(`  GPU memory with Broadcast (gate 0, 10 NAT questions): peak ${f(t.gate0?.peakMiB)} MiB, on GPU ${f(t.gate0?.onGpu)}, eye contact ${f(t.gate0?.effectState)}`);
  L.push('  GPU memory without Broadcast: not measured by this chain', '  RAM working set: not measured by this chain');
  return L.join('\n');
}

export function main() {
  const out = path.join(HERE, 'out'), vdir = path.join(HERE, 'grade', 'verdicts');
  const key = J(path.join(HERE, 'blind', 'KEY.json')), verdicts = {}, blocks = {};
  for (const tag of Object.keys(key)) { const f = path.join(vdir, `${tag}.json`); if (fs.existsSync(f)) verdicts[tag] = J(f); }
  for (const id of new Set(Object.values(key).map((e) => e.block))) blocks[id] = J(path.join(out, `${id}.json`));
  const g0 = path.join(out, 'gate0.json');
  const t = tallyG({ all: J(path.join(H, 'data', 'roster.json')), key, verdicts, blocks, gate0: fs.existsSync(g0) ? J(g0) : null, w38: getW38() });
  const txt = formatTally(t);
  fs.writeFileSync(path.join(HERE, 'tally-g.out.txt'), txt + '\n');
  fs.writeFileSync(path.join(HERE, 'tally-g.json'), JSON.stringify(t, (k, v) => (v === Infinity ? 'Infinity' : v), 1));
  console.log(txt);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(); } catch (e) { console.error(String(e.message)); process.exit(1); }
}
