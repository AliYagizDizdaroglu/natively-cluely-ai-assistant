// lv-1205 tally core: PREREG.frozen.md sections 4-7 applied mechanically (pure; no I/O). Numbers only, never text.
// Input:
//   items        [{id, roster, cls: 'EASY'|'HARD'|'FU'}]   the scored items
//   arms         {'LIVE-r1','LIVE-r2','QWEN-r1','QWEN-r3','GEM': {verdicts: {id: {correctness,on_topic,delivery}}, holes: {id: reason}}}
//   noAudio      ids excluded from ALL arms and from reliability / early stop (harness failure)
//   gradeExcluded ids excluded from ALL arms after a second bad grader output (their packet's items)
//   status       {r1, r2}: 'complete' | 'not-run-service' | 'early-stop' (r2 skipped after r1) | 'budget-stop'
export const SAMPLES = { LIVE: ['LIVE-r1', 'LIVE-r2'], QWEN: ['QWEN-r1', 'QWEN-r3'], GEM: ['GEM'] };
// PREREG section 6 margins (m = d(n,a,b) rounded as printed there)
export const MARGINS = { GEM: { MH: 0.09, HARD: 0.12, FU: 0.14 }, QWEN: { MH: 0.08, HARD: 0.10, FU: 0.11 } };
export const NOISE = 0.21;                 // 2 x 0.104 (PREREG section 7)
export const HOLE_FRACTION = 0.05;         // check 3: LIVE holes > 12 of 252
export const EARLY_STOP_FRACTION = 0.20;   // section 3: > 25 of 126 in rep 1
export const GRADER_EXCLUDE_FRACTION = 0.10;
const EPS = 1e-9;

export function classify(v) {
  if (v.correctness === 2 && v.on_topic === 2 && v.delivery >= 1) return 'acceptable';
  if (v.correctness === 0) return 'wrong';
  return 'weak';
}
export const earlyStopFires = (holes, scoredNoAudioExcluded) => holes > EARLY_STOP_FRACTION * scoredNoAudioExcluded + EPS;

const ge = (a, b) => a >= b - EPS;
const SETS = { EASY: (c) => c === 'EASY', HARD: (c) => c === 'HARD', FU: (c) => c === 'FU', MH: (c) => c !== 'EASY', ALL: () => true };

export function tally({ items, arms, noAudio = [], gradeExcluded = [], status = { r1: 'complete', r2: 'complete' } }) {
  const out = { status, firedCheck: 'none', reasons: [], verdict: {}, excluded: { noAudio: [...noAudio], grader: [...gradeExcluded] } };
  const both = (v, why, check) => { out.verdict = { GEM: v, QWEN: v }; out.firedCheck = check; out.reasons.push(why); return out; };

  // check 1: not run / early stop / budget stop (section 3), before anything else
  const states = [status.r1, status.r2].filter(Boolean);
  if (states.includes('budget-stop')) return both('NO VERDICT (budget stop)', 'weekly usage > 92%: partial, no verdict', '1');
  if (states.includes('not-run-service')) return both('NOT RUN (service)', 'health gate failed three times: rep not run', '1');
  if (states.includes('early-stop')) return both('NOT ACCEPTABLE (reliability)', 'rep 1 LIVE holes > 20%: rep 2 not run, nothing graded', '1');

  const NA = new Set(noAudio), GX = new Set(gradeExcluded);
  const scored = items.filter((i) => !NA.has(i.id));            // no-audio items leave every arm and every count
  const counted = scored.filter((i) => !GX.has(i.id));          // grader-failed items leave the rates only
  const per = {};
  for (const [name, a] of Object.entries(arms)) {
    for (const id of Object.keys({ ...a.verdicts, ...a.holes })) if (NA.has(id)) throw new Error(`${name}: ${id} is a no-audio item but the arm has a verdict or hole for it`);
    for (const i of scored) {
      const v = a.verdicts[i.id], h = a.holes[i.id];
      if (v && h) throw new Error(`${name}: ${i.id} has both a verdict and a hole`);
      if (!v && !h && !GX.has(i.id)) throw new Error(`${name}: ${i.id} has neither a verdict nor a hole`);
    }
    const bySet = {};
    for (const [sname, inSet] of Object.entries(SETS)) {
      const its = counted.filter((i) => inSet(i.cls));
      const c = { n: its.length, acceptable: 0, weak: 0, wrong: 0, holes: 0 };
      for (const i of its) {
        if (a.holes[i.id]) c.holes++;
        else c[classify(a.verdicts[i.id])]++;
      }
      c.answered = c.n - c.holes;
      c.rate = c.n ? c.acceptable / c.n : NaN;
      c.answeredOnlyRate = c.answered ? c.acceptable / c.answered : NaN;
      bySet[sname] = c;
    }
    per[name] = bySet;
  }
  out.perSample = per;
  const arm = (key) => {                      // arm rate = mean over its samples; counts are summed over samples
    const ss = SAMPLES[key].map((s) => per[s]);
    if (ss.some((s) => !s)) throw new Error(`arm ${key}: missing sample (${SAMPLES[key].filter((s) => !per[s]).join(',')})`);
    const r = {};
    for (const sname of Object.keys(SETS)) {
      const mean = (f) => ss.reduce((t, s) => t + f(s[sname]), 0) / ss.length;
      r[sname] = { n: ss[0][sname].n, samples: ss.length, rate: mean((c) => c.rate), answeredOnlyRate: mean((c) => c.answeredOnlyRate),
        acceptable: mean((c) => c.acceptable), weak: mean((c) => c.weak), wrong: mean((c) => c.wrong), holes: mean((c) => c.holes),
        wrongSum: ss.reduce((t, s) => t + s[sname].wrong, 0), holesSum: ss.reduce((t, s) => t + s[sname].holes, 0) };
    }
    return r;
  };
  out.rates = { LIVE: arm('LIVE'), QWEN: arm('QWEN'), GEM: arm('GEM') };

  // report-only breakdown per roster (never decides)
  out.perRoster = {};
  for (const roster of [...new Set(items.map((i) => i.roster))]) {
    out.perRoster[roster] = {};
    for (const [name, a] of Object.entries(arms)) {
      const its = counted.filter((i) => i.roster === roster);
      let acc = 0, hol = 0;
      for (const i of its) { if (a.holes[i.id]) hol++; else if (classify(a.verdicts[i.id]) === 'acceptable') acc++; }
      out.perRoster[roster][name] = { n: its.length, acceptable: acc, holes: hol, rate: its.length ? acc / its.length : NaN };
    }
  }

  // check 2: noise (QWEN r1 vs r3 on MH)
  const dq = Math.abs(per['QWEN-r1'].MH.rate - per['QWEN-r3'].MH.rate);
  out.noise = { diff: dq, threshold: NOISE, fires: dq > NOISE + EPS };
  // check 3: reliability (before grading; no-audio excluded; EASY included: 252 = 2 x 126)
  const liveHoles = SAMPLES.LIVE.reduce((t, s) => t + scored.filter((i) => arms[s].holes[i.id]).length, 0);
  const denominator = SAMPLES.LIVE.length * scored.length;
  out.reliability = { liveHoles, denominator, limit: HOLE_FRACTION * denominator, fires: liveHoles > HOLE_FRACTION * denominator + EPS };
  // check 4 (cap applied after the table): LIVE r1 vs r2 on MH
  const dl = Math.abs(per['LIVE-r1'].MH.rate - per['LIVE-r2'].MH.rate);
  out.stability = { diff: dl, threshold: NOISE, fires: dl > NOISE + EPS };
  // grader exclusion (section 4): > 10% of MH excluded -> INCONCLUSIVE
  const mhAll = scored.filter((i) => i.cls !== 'EASY').length, mhEx = scored.filter((i) => i.cls !== 'EASY' && GX.has(i.id)).length;
  out.graderExclusion = { excludedMH: mhEx, mh: mhAll, share: mhAll ? mhEx / mhAll : 0, fires: mhAll > 0 && mhEx / mhAll > GRADER_EXCLUDE_FRACTION + EPS };

  // safety (section 7)
  const L = out.rates.LIVE, Q = out.rates.QWEN, G = out.rates.GEM;
  out.safety = {
    GEM: { liveWrongMean: L.MH.wrongSum / 2, gemWrong: G.MH.wrongSum, pass: L.MH.wrongSum / 2 <= G.MH.wrongSum + 2 + EPS },
    QWEN: { liveWrong: L.MH.wrongSum, qwenWrong: Q.MH.wrongSum, pass: L.MH.wrongSum <= Q.MH.wrongSum + 3 + EPS,
      // the PREREG line does not say whether LIVE is summed or averaged; reported beside the decision, decides nothing
      passIfMeans: L.MH.wrongSum / 2 <= Q.MH.wrongSum / 2 + 3 + EPS },
  };

  // table
  const table = {};
  for (const x of ['GEM', 'QWEN']) {
    const X = out.rates[x], m = MARGINS[x], s = out.safety[x];
    const passMH = ge(L.MH.rate, X.MH.rate - m.MH), passHARD = ge(L.HARD.rate, X.HARD.rate - m.HARD), passFU = ge(L.FU.rate, X.FU.rate - m.FU);
    let v;
    if (!passMH || !s.pass) v = 'NOT ACCEPTABLE';
    else if (passHARD && passFU) v = 'ACCEPTABLE';
    else v = 'INCONCLUSIVE';
    table[x] = { passMH, passHARD, passFU, safety: s.pass, verdict: v, thresholds: { MH: X.MH.rate - m.MH, HARD: X.HARD.rate - m.HARD, FU: X.FU.rate - m.FU } };
  }
  out.table = table;

  // order: 2, 3, grader exclusion (not numbered in PREREG), table, 4
  if (out.noise.fires) return both('INCONCLUSIVE', `check 2: |QWEN r1 - QWEN r3| on MH = ${dq.toFixed(3)} > ${NOISE}`, '2');
  if (out.reliability.fires) return both('NOT ACCEPTABLE (reliability)', `check 3: LIVE holes ${liveHoles} of ${denominator} > ${(HOLE_FRACTION * denominator).toFixed(1)}`, '3');
  if (out.graderExclusion.fires) return both('INCONCLUSIVE', `${mhEx} of ${mhAll} MH items excluded after bad grader output (> 10%)`, 'grader-exclusion');
  out.verdict = { GEM: table.GEM.verdict, QWEN: table.QWEN.verdict };
  out.firedCheck = 'none';
  if (out.stability.fires) {
    for (const x of ['GEM', 'QWEN']) if (out.verdict[x] === 'ACCEPTABLE') { out.verdict[x] = 'INCONCLUSIVE'; out.firedCheck = '4'; out.reasons.push(`check 4: |LIVE r1 - LIVE r2| on MH = ${dl.toFixed(3)} > ${NOISE}: ACCEPTABLE vs ${x} capped to INCONCLUSIVE`); }
  }
  return out;
}
