// D6: stall-timer simulation over recorded flight logs (natively_debug.log). Read-only.
// Prints ids, counts and milliseconds only; never prompt or answer text.
// usage: node stall-sim.mjs <out.json> <label=path> [<label=path> ...]
import fs from 'node:fs';
const [outPath, ...specs] = process.argv.slice(2);
if (!outPath || !specs.length) throw new Error('usage: node stall-sim.mjs <out.json> <label=path> ...');
const TIMERS = [4000, 5000, 6000, 8000];

function parseRun(label, file) {
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const rounds = []; let cur = null; let pending = null; let t0 = null, t1 = null;
  for (const ln of lines) {
    const ts = ln.match(/^(\d{4}-\d\d-\d\dT[\d:.]+Z)/);
    if (ts) { const t = Date.parse(ts[1]); if (t0 === null) t0 = t; t1 = t; }
    let m;
    if ((m = ln.match(/\[Drill\] gemini-fail answer=(\d+) kind=(\w+) round=(\w+)/))) { pending = m[2] + ':' + m[3]; continue; }  // the drill line is logged BEFORE the round's front= line
    if (/verbal hedge: front=/.test(ln)) {
      cur = { run: label, idx: rounds.length, drill: null, start: null, qFirst: null, leg: null, winner: null, winMs: null, noAnswer: false, frontFailed: false };
      if (pending) { cur.drill = pending.split(':')[0]; cur.drillRound = pending.split(':')[1]; pending = null; }
      rounds.push(cur); continue;
    }
    if (!cur) continue;
    if ((m = ln.match(/qwen leg: start reason=(\S+) round=(\S+) .* at (\d+)ms/))) cur.start = { reason: m[1], round: m[2], at: +m[3] };
    else if ((m = ln.match(/qwen leg: first token at (\d+)ms \(leg (\d+)ms\)/))) { cur.qFirst = +m[1]; cur.leg = +m[2]; }
    else if ((m = ln.match(/verbal hedge: won by (\S+) at (\d+)ms; other=(\S+)/))) { cur.winner = m[1]; cur.winMs = +m[2]; }
    else if (/verbal hedge: no answer/.test(ln)) cur.noAnswer = true;
  }
  return { label, file, rounds, hours: (t1 - t0) / 3.6e6 };
}

const runs = specs.map(s => { const i = s.indexOf('='); return parseRun(s.slice(0, i), s.slice(i + 1)); });
const rounds = runs.flatMap(r => r.rounds);

// Gemini first-token time G: observed when Gemini won; null = censored (Qwen won first) ; Infinity = no Gemini token at all.
for (const r of rounds) {
  if (r.winner && r.winner.startsWith('gemini')) r.G = r.winMs;
  else if (r.winner === 'qwen-local') r.G = null;
  else r.G = Infinity;
  r.kind = r.drill ? 'drill-' + r.drill : 'natural';
}
const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const k = (s.length - 1) * p, f = Math.floor(k); return Math.round(s[f] + (s[Math.min(f + 1, s.length - 1)] - s[f]) * (k - f)); };

// Qwen leg latency (start -> first token) under a stall, measured in the drill rounds where Gemini was forced to hang.
const legStall = rounds.filter(r => r.kind === 'drill-stall' && r.leg != null).map(r => r.leg);
const legBoth = rounds.filter(r => r.kind === 'drill-both' && r.leg != null).map(r => r.leg);
// Natural Qwen wins / legs also give leg samples (none expected in this data; reported).
const legNatural = rounds.filter(r => r.kind === 'natural' && r.leg != null).map(r => r.leg);

const nat = rounds.filter(r => r.kind === 'natural');
const natCensored = nat.filter(r => r.G === null);      // Qwen won a natural round: its Gemini time is unknown
const natInf = nat.filter(r => r.G === Infinity);       // no Gemini token and no Qwen win
const natObs = nat.filter(r => Number.isFinite(r.G));

const sim = {};
for (const S of TIMERS) {
  const starts = natObs.filter(r => r.G > S);            // Qwen starts at S iff no Gemini token by then
  const wasted = starts.length;                           // Gemini still answered (observed G)
  // first word: observed rounds only. Start rounds: min(G, S+L) over the empirical stall L (each L equally likely).
  const fw = [];
  for (const r of natObs) {
    if (r.G <= S) fw.push(r.G);
    else for (const L of legStall) fw.push(Math.min(r.G, S + L));
  }
  const fwNoQwen = natObs.map(r => r.G);
  // Per-round weight in pooled quantiles: starts rounds contribute |L| samples; normalise by resampling to equal weight.
  const fwW = []; // weighted pooled: replicate non-start rounds |L| times
  for (const r of natObs) { if (r.G <= S) for (let i = 0; i < legStall.length; i++) fwW.push(r.G); else for (const L of legStall) fwW.push(Math.min(r.G, S + L)); }
  const flip = natObs.filter(r => r.G > S).map(r => ({ run: r.run, idx: r.idx, G: r.G, wins: legStall.filter(L => S + L < r.G).length / legStall.length }));
  // Qwen wins (S+L < G): expected count over the empirical L, and how many seconds earlier the first word is.
  let gainSum = 0, gainSmall = 0;
  for (const r of natObs) for (const L of legStall) if (S + L < r.G) { const g = r.G - (S + L); gainSum += g / legStall.length; if (g < 2000) gainSmall += 1 / legStall.length; }
  sim[S] = {
    qwen_win_gain_total_s: +(gainSum / 1000).toFixed(1), qwen_wins_gain_under_2s: +gainSmall.toFixed(2),
    first_word_p95: q(fwW, .95), first_word_mean: Math.round(fwW.reduce((a, b) => a + b, 0) / fwW.length),
    first_word_mean_noqwen: Math.round(fwNoQwen.reduce((a, b) => a + b, 0) / fwNoQwen.length),
    rounds: natObs.length,
    starts: starts.length,
    gemini_answered_anyway: wasted,
    qwen_wins_expected: +flip.reduce((a, b) => a + b.wins, 0).toFixed(2),
    first_word_p50: q(fwW, .5), first_word_p90: q(fwW, .9), first_word_max: Math.max(...fwW),
    first_word_p50_noqwen: q(fwNoQwen, .5), first_word_p90_noqwen: q(fwNoQwen, .9),
  };
}

// Calibration per run, at the shipped 6 s: recorded stall starts vs simulated (G>6000 or no Gemini token), on non-drilled rounds.
const calib = runs.map(r => {
  const nr = r.rounds.filter(x => x.kind === 'natural');
  return {
    run: r.label, rounds: r.rounds.length, drilled_rounds: r.rounds.length - nr.length, hours: +r.hours.toFixed(3),
    recorded_stall_starts_natural: nr.filter(x => x.start && x.start.reason === 'stall').length,
    recorded_starts_all_reasons_natural: nr.filter(x => x.start).length,
    simulated_at_6s_natural: nr.filter(x => x.G === Infinity || x.G === null || x.G > 6000).length,
    qwen_won_natural: nr.filter(x => x.winner === 'qwen-local').length,
    recorded_stall_starts_drilled: r.rounds.filter(x => x.kind !== 'natural' && x.start && x.start.reason === 'stall').length,
  };
});

// Per-run starts at each timer (noise across runs) and starts per 40-question hour (the cost model's hour) and per harness hour.
const perRun = runs.map(r => {
  const o = r.rounds.filter(x => x.kind === 'natural' && Number.isFinite(x.G));
  const row = { run: r.label, n: o.length, harness_hours: +r.hours.toFixed(3), gP50: q(o.map(x => x.G), .5), gP90: q(o.map(x => x.G), .9) };
  for (const S of TIMERS) { const st = o.filter(x => x.G > S).length; row['starts_' + S] = st; }
  return row;
});
// Forced-stall rounds (f3 drill: Gemini hung on purpose): the first word is S + Qwen leg, measured leg per round.
const forced = {};
for (const S of TIMERS) {
  const fw = legStall.map(L => S + L);
  forced[S] = { n: fw.length, p50: q(fw, .5), p90: q(fw, .9), max: Math.max(...fw) };
}
const out = {
  forced_stall_first_word: forced, perRun,
  drilled_rounds: rounds.filter(r => r.kind !== 'natural').length,
  timers: TIMERS, runs: runs.map(r => ({ run: r.label, rounds: r.rounds.length, hours: +r.hours.toFixed(3) })),
  rounds_total: rounds.length, natural: nat.length, natural_observed_G: natObs.length, natural_censored_qwen_win: natCensored.length, natural_no_gemini_token: natInf.length,
  leg_stall: { n: legStall.length, p50: q(legStall, .5), p90: q(legStall, .9), min: Math.min(...legStall), max: Math.max(...legStall) },
  leg_both_instant: legBoth, leg_natural: legNatural,
  gemini_G_natural: { n: natObs.length, p50: q(natObs.map(r => r.G), .5), p90: q(natObs.map(r => r.G), .9), over4s: natObs.filter(r => r.G > 4000).length, over5s: natObs.filter(r => r.G > 5000).length, over6s: natObs.filter(r => r.G > 6000).length, over8s: natObs.filter(r => r.G > 8000).length, over10s: natObs.filter(r => r.G > 10000).length },
  sim, calib,
  rows_over4s: natObs.filter(r => r.G > 4000).map(r => ({ run: r.run, idx: r.idx, G: r.G, recStart: r.start ? r.start.at : null })),
};
fs.writeFileSync(outPath, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
