import fs from 'node:fs';
const CA = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/cue-async';
const rd = (f) => JSON.parse(fs.readFileSync(`${CA}/${f}`, 'utf8'));
const R = { C1: rd('runs/caC1.json'), N1: rd('runs/caN1.json'), C2: rd('runs/caC2.json'), N2: rd('runs/caN2.json') };
const L = rd('labeler.json');
const ids = Object.keys(R.C1);
const q = (a, p) => { const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p, lo = Math.floor(i); return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo); };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const f = (x) => Math.round(x * 10) / 10;
const pool = (A, B, fn) => [...ids.map((i) => fn(R[A][i])), ...ids.map((i) => fn(R[B][i]))];
const blockLen = (e) => { const k = e.raw.indexOf('\n\n'); return k + 2; };
const cueLines = (e) => e.raw.slice(0, blockLen(e)).split('\n').filter((l) => /^\d\|/.test(l)).length;
const rows = [];
const arm = (name, A, B) => ({ name, ttft: pool(A, B, (e) => e.ttft), total: pool(A, B, (e) => e.total), thoughts: pool(A, B, (e) => e.thoughts), words: pool(A, B, (e) => e.words) });
const arms = [arm('C', 'C1', 'C2'), arm('NC', 'N1', 'N2')];
let md = '# Cue-async spike metrics (3.5-lite HIGH, 21 ids x 2 reps per arm; throwaway)\n\n| arm | ttft p50 | ttft p90 | total p50 | total p90 | thoughts p50 | thoughts mean | words p50 | words mean |\n|---|---|---|---|---|---|---|---|---|\n';
for (const a of arms) md += `| ${a.name} | ${f(q(a.ttft, .5))} | ${f(q(a.ttft, .9))} | ${f(q(a.total, .5))} | ${f(q(a.total, .9))} | ${f(q(a.thoughts, .5))} | ${f(mean(a.thoughts))} | ${f(q(a.words, .5))} | ${f(mean(a.words))} |\n`;
// paired
const d = [], dRep = { 1: [], 2: [] }, dTot = [], dThought = [];
for (const rep of [1, 2]) for (const i of ids) { const c = R['C' + rep][i], n = R['N' + rep][i]; const x = n.ttft - c.ttft; d.push(x); dRep[rep].push(x); dTot.push(n.total - c.total); dThought.push(n.thoughts - c.thoughts); }
md += `\nPaired NC - C (ms), n=42: ttft median ${f(q(d, .5))} (rep1 ${f(q(dRep[1], .5))}, rep2 ${f(q(dRep[2], .5))}), mean ${f(mean(d))}; NC faster in ${d.filter((x) => x < 0).length}/42; total median ${f(q(dTot, .5))}; thoughts median ${f(q(dThought, .5))}\n`;
// cue lines
const cl = []; for (const rep of [1, 2]) for (const i of ids) cl.push(cueLines(R['C' + rep][i]));
const ll = L.map((x) => x.cues.length), lms = L.map((x) => x.ms);
md += `\nCue lines: C in-prompt total ${cl.reduce((a, b) => a + b, 0)} over 42 (mean ${f(mean(cl))}); labeler (NC answers) total ${ll.reduce((a, b) => a + b, 0)} over ${L.length} items (mean ${f(mean(ll))}), malformed ${L.filter((x) => !x.cues.length).length}\n`;
md += `Labeler latency (n=${L.length}, rep1 only; quota 429 stopped the rest): p50 ${f(q(lms, .5))} ms, p90 ${f(q(lms, .9))} ms, max ${Math.max(...lms)} ms\n`;
// estimate C first spoken word
const est = [], frac = []; for (const rep of [1, 2]) for (const i of ids) { const e = R['C' + rep][i]; const fr = blockLen(e) / e.raw.length; frac.push(fr); est.push(e.ttft + fr * (e.total - e.ttft)); }
md += `\nESTIMATE C time-to-first-SPOKEN-word = ttft + (blockChars/rawLen) x (total - ttft): p50 ${f(q(est, .5))} ms, p90 ${f(q(est, .9))} ms, mean ${f(mean(est))}; block fraction of raw mean ${f(mean(frac) * 100)}%. Compare NC ttft p50 ${f(q(arms[1].ttft, .5))} ms (NC first token is spoken). Linear char-rate assumption; not measured.\n`;
const paired = []; for (const rep of [1, 2]) for (const i of ids) { const e = R['C' + rep][i], n = R['N' + rep][i]; paired.push(n.ttft - (e.ttft + blockLen(e) / e.raw.length * (e.total - e.ttft))); }
md += `Paired NC ttft - C est. first-spoken (ms): median ${f(q(paired, .5))}\n`;
fs.writeFileSync(`${CA}/METRICS.md`, md); console.log(md);

// blind export
let seed = 20261021; const rnd = () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const shuf = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
fs.mkdirSync(`${CA}/blind`, { recursive: true }); fs.mkdirSync(`${CA}/keyhold`, { recursive: true });
const items = []; for (const rep of [1, 2]) for (const i of ids) items.push({ id: i, rep });
const order = shuf(items), pairs = [], key = {};
order.forEach((it, k) => { const kk = 'q' + String(k + 1).padStart(3, '0'); const c = R['C' + it.rep][it.id], n = R['N' + it.rep][it.id];
  const swap = rnd() < 0.5; pairs.push({ key: kk, question: c.q, A: swap ? n.spoken : c.spoken, B: swap ? c.spoken : n.spoken }); key[kk] = { id: it.id, rep: it.rep, A: swap ? 'NC' : 'C', B: swap ? 'C' : 'NC' }; });
fs.writeFileSync(`${CA}/blind/pairs.json`, JSON.stringify(pairs, null, 1)); fs.writeFileSync(`${CA}/keyhold/key.json`, JSON.stringify(key, null, 1));
const cues = [], ck = {}; let kn = 0;
for (const it of shuf(ids)) { const lab = L.find((x) => x.rep === 1 && x.id === it); if (!lab || !lab.cues.length) continue; kn++;
  const kk = 'c' + String(kn).padStart(3, '0'); const c = R.C1[it], n = R.N1[it];
  const inprompt = c.raw.slice(0, blockLen(c)).split('\n').filter((l) => /^\d\|/.test(l)).map((l) => l.trim());
  const swap = rnd() < 0.5; cues.push({ key: kk, question: c.q, answer: n.spoken, setA: swap ? lab.cues : inprompt, setB: swap ? inprompt : lab.cues }); ck[kk] = { id: it, setA: swap ? 'labeler' : 'in-prompt', setB: swap ? 'in-prompt' : 'labeler' }; }
fs.writeFileSync(`${CA}/blind/cues.json`, JSON.stringify(cues, null, 1)); fs.writeFileSync(`${CA}/keyhold/cue-key.json`, JSON.stringify(ck, null, 1));
console.log('pairs', pairs.length, 'cue items', cues.length);
