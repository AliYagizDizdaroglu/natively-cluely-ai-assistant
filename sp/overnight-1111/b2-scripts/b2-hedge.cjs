// Hedge timing per run: pairs each `verbal hedge: front=` with its `back started at` and `won by` by timestamp arithmetic.
// Front first token F (ms from hedge start) is KNOWN when the front won, else censored (> win time). Back latency B (ms from back start)
// is KNOWN when the back won, else censored. Then simulates answer time = min(F, trig + B) for candidate triggers (censored values
// handled as lower bounds: reported as a range [optimistic, pessimistic]).
const fs = require('fs'); const path = require('path');
const [runsDir, ...runs] = process.argv.slice(2);
const pct = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
const all = [];
for (const run of runs) {
  const L = fs.readFileSync(path.join(runsDir, run, 'natively_debug.log'), 'utf8').split(/\r?\n/);
  const open = []; const done = [];
  for (const l of L) {
    const m = /^(\S+Z) /.exec(l); if (!m) continue; const at = Date.parse(m[1]); let r;
    if ((r = /verbal hedge: front=(\S+) back=(\S+) trigger=(\d+)ms/.exec(l))) open.push({ start: at, front: r[1], back: r[2], trig: Number(r[3]), backAt: null, reason: null, win: null, winAt: null, other: null, none: false });
    else if ((r = /verbal hedge: back started at (\d+)ms reason=(\S+)/.exec(l))) { const h = open.find((h) => h.backAt === null && Math.abs(h.start + Number(r[1]) - at) <= 60); if (h) { h.backAt = Number(r[1]); h.reason = r[2]; } }
    else if ((r = /verbal hedge: won by (\S+) at (\d+)ms; other=(\S+)/.exec(l))) { const i = open.findIndex((h) => Math.abs(h.start + Number(r[2]) - at) <= 60); if (i >= 0) { const h = open.splice(i, 1)[0]; h.win = r[1]; h.winAt = Number(r[2]); h.other = r[3]; done.push(h); } }
    else if (/verbal hedge: no answer/.test(l)) { const h = open.shift(); if (h) { h.none = true; done.push(h); } }
  }
  for (const h of done) h.run = run;
  all.push(...done);
  const std = done.filter((h) => h.front.includes('3.5') && !h.none);
  const frontWonEarly = std.filter((h) => h.win === h.front && h.backAt === null);
  const frontWonLate = std.filter((h) => h.win === h.front && h.backAt !== null);
  const backWon = std.filter((h) => h.win === h.back);
  const winT = std.map((h) => h.winAt);
  console.log(`${run}: hedges ${done.length} (front 3.5: ${std.length}, redirect/other front: ${done.length - std.length - done.filter((h) => h.none).length}, no answer: ${done.filter((h) => h.none).length}); front won <trigger ${frontWonEarly.length}, front won after trigger ${frontWonLate.length}, back won ${backWon.length}; win-at p50 ${pct(winT, .5)} p90 ${pct(winT, .9)} max ${Math.max(...winT)}`);
}
// pooled
const std = all.filter((h) => h.front.includes('3.5') && !h.none && h.trig === 5000);
const F = std.map((h) => h.win === h.front ? { v: h.winAt, cens: false } : { v: h.winAt, cens: true });           // front first token (ms from start)
const B = std.filter((h) => h.backAt !== null && h.reason === 'trigger').map((h) => h.win === h.back ? { v: h.winAt - h.backAt, cens: false } : { v: h.winAt - h.backAt, cens: true });
const fk = F.filter((x) => !x.cens).map((x) => x.v), bk = B.filter((x) => !x.cens).map((x) => x.v);
console.log(`POOLED n=${std.length}: front first-token known ${fk.length} (p50 ${pct(fk, .5)} p90 ${pct(fk, .9)}), censored ${F.length - fk.length} (front > win time); share front > 2000ms: ${(F.filter((x) => x.v > 2000).length / F.length * 100).toFixed(0)}%, > 2500: ${(F.filter((x) => x.v > 2500).length / F.length * 100).toFixed(0)}%, > 3000: ${(F.filter((x) => x.v > 3000).length / F.length * 100).toFixed(0)}%, > 5000: ${(F.filter((x) => x.v > 5000).length / F.length * 100).toFixed(0)}%`);
console.log(`   back latency from its start, known ${bk.length}: p50 ${pct(bk, .5)} p90 ${pct(bk, .9)} max ${Math.max(...bk)}; censored ${B.length - bk.length}`);
console.log(`   front known values sorted: ${[...fk].sort((a, b) => a - b).join(',')}`);
console.log(`   back known values sorted: ${[...bk].sort((a, b) => a - b).join(',')}`);
// simulate: per hedge, answer = min(F, trig+B). F known or lower bound; B: when back won, known; when front won after trigger, B > win - backAt; when front won early (back not started), B unknown -> sample from known B (empirical, by rank) for an expected value.
for (const trig of [5000, 3500, 3000, 2500, 2000, 1500, 0]) {
  const outs = [];
  for (const h of std) {
    const Fv = h.win === h.front ? h.winAt : null; const FlowerBound = h.winAt;
    let Bv = h.win === h.back && h.backAt !== null ? h.winAt - h.backAt : null;
    const Bs = Bv !== null ? [Bv] : bk;  // unknown back: every known back latency, averaged over
    const vals = Bs.map((b) => {
      const back = trig + b; const front = Fv ?? Infinity;
      // censored front (front lost): it is > winAt; its true value unknown: optimistic assumption front = Infinity (back decides)
      return Math.min(front, back);
    });
    outs.push(vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  const backFires = std.filter((h) => (h.win === h.front ? h.winAt : Infinity) > trig).length;
  console.log(`   trigger ${trig}: est. first-token p50 ${pct(outs, .5).toFixed(0)} p90 ${pct(outs, .9).toFixed(0)}; back requests ${backFires}/${std.length} (${(backFires / std.length * 100).toFixed(0)}%)`);
}
