// Per-question compare of in-app grades n4 (12-15) vs n5 (12-16). Prints ids, legs, word counts, scores only; never text.
import fs from 'fs';
import { verdictOf } from 'file:///C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.judge.mjs';
const B = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/.claude/worktrees/whole-turn/.claude/';
const S = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/';
const runs = {
  old: { run: B + 'wt-n5/electron/test/golden/interview60.runs/2026-12-22T01-32-51-q4d-flight', v: S + 'q4d-1222/grade-q4d-o56/verdicts' },
  new: { run: B + 'wt-n5/electron/test/golden/interview60.runs/2026-12-22T12-43-46-l4-flight', v: S + 'live4-router/grade-l4/verdicts' },
};
const J = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
if (process.argv[2] === 'shape') {
  const p = J(runs.new.run + '/interview60.judge.pairs.json');
  const x = Array.isArray(p) ? p[0] : Object.values(p)[0];
  console.log(Array.isArray(p) ? 'top array' : 'top obj', Object.keys(p).length, typeof x, Array.isArray(x) ? 'arr' + x.length + ' ' + JSON.stringify(Object.keys(x[0] ?? {})) : JSON.stringify(Object.keys(x)));
  process.exit(0);
}
const load = (r) => {
  const by = J(r.run + '/interview60.judge.answeredBy.json');
  const raw = J(r.run + '/interview60.judge.pairs.json');
  const words = {};
  const walk = (p) => {
    if (Array.isArray(p)) return p.forEach(walk);
    if (!p || typeof p !== 'object') return;
    const id = p.id ?? p.itemId; const a = p.answer ?? p.response ?? p.a;
    if (id && typeof a === 'string') { words[id] = a.trim().split(/\s+/).filter(Boolean).length; return; }
    Object.values(p).forEach(walk);
  };
  walk(raw);
  return { by, words, g1: J(r.v + '/verdicts.inapp.g1.json'), g2: J(r.v + '/verdicts.inapp.g2.json') };
};
const O = load(runs.old), N = load(runs.new);
const sc = (s) => (s ? s.correctness + s.on_topic + s.delivery : 0);
const v = (s) => (s ? verdictOf(s)[0] : '-');
const leg = (b) => (b?.answeredBy ?? '-').replace('gemini-', '').replace('-flash-lite', 'L').replace('3.8-live', 'Live');
const f = (G, id, k) => (G.g1[id]?.[k] ?? 0) + (G.g2[id]?.[k] ?? 0);
const rows = Object.keys(N.g1).map((id) => ({
  id, oLeg: leg(O.by[id]), nLeg: leg(N.by[id]), oW: O.words[id] ?? '-', nW: N.words[id] ?? '-',
  o: sc(O.g1[id]) + sc(O.g2[id]), n: sc(N.g1[id]) + sc(N.g2[id]),
  ov: v(O.g1[id]) + v(O.g2[id]), nv: v(N.g1[id]) + v(N.g2[id]),
  dC: f(N, id, 'correctness') - f(O, id, 'correctness'), dT: f(N, id, 'on_topic') - f(O, id, 'on_topic'), dD: f(N, id, 'delivery') - f(O, id, 'delivery'),
}));
console.log('words found old/new:', Object.keys(O.words).length, Object.keys(N.words).length, ' items', rows.length);
console.log('id     oldLeg  newLeg   oldW newW  score(2 graders, max 12)  verdicts g1g2   dCorr dTopic dDeliv');
for (const r of rows.filter((r) => r.ov !== r.nv || r.o !== r.n).sort((a, b) => (a.n - a.o) - (b.n - b.o)))
  console.log(`${r.id.padEnd(7)}${r.oLeg.padEnd(8)}${r.nLeg.padEnd(9)}${String(r.oW).padStart(4)} ${String(r.nW).padStart(4)}   ${r.o}->${r.n} (${r.n - r.o >= 0 ? '+' : ''}${r.n - r.o})   ${r.ov}->${r.nv}   ${r.dC} ${r.dT} ${r.dD}`);
const sum = (k, rs = rows) => rs.reduce((s, r) => s + r[k], 0);
console.log('totals: score', sum('o'), '->', sum('n'), ' dCorr', sum('dC'), ' dTopic', sum('dT'), ' dDeliv', sum('dD'));
const g = {};
for (const r of rows) { const k = `${r.oLeg}->${r.nLeg}`; (g[k] ??= { n: 0, d: 0 }); g[k].n++; g[k].d += r.n - r.o; }
console.log('by leg transition (n, score change):', JSON.stringify(g));
const med = (a) => { const s = a.filter((x) => typeof x === 'number').sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : '-'; };
for (const L of ['Live', '3.5L', '3.1L', 'qwen-local']) {
  const o = rows.filter((r) => r.oLeg === L), n = rows.filter((r) => r.nLeg === L);
  console.log(`${L}: old n ${o.length} median words ${med(o.map((r) => r.oW))} mean score ${(sum('o', o) / (o.length || 1)).toFixed(2)} | new n ${n.length} median words ${med(n.map((r) => r.nW))} mean score ${(sum('n', n) / (n.length || 1)).toFixed(2)}`);
}
console.log('distinct legs old:', [...new Set(rows.map((r) => r.oLeg))].join(','), ' new:', [...new Set(rows.map((r) => r.nLeg))].join(','));
