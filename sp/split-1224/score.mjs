// node score.mjs [v] : reads raw/<arm>-p*.json + clips/manifest.json. Prints ids, counts and times only (v = one line per item). Writes score.json.
// Answer call = show_answer or hand_off. Early = before the true end - 300 ms. Final = at/after it. Times are ms from clip start.
import fs from 'node:fs'; import { K1, K2, K3, K4, K5 } from './items.mjs';
const man = JSON.parse(fs.readFileSync('clips/manifest.json')).filter((m) => !m.tune), V = process.argv[2] === 'v';
// halves of each item, only to measure how much of each the model's `question` field covers (share of words of 5+ letters)
const words = (s) => [...new Set(s.toLowerCase().replace(/[^a-z ]+/g, ' ').split(/\s+/).filter((w) => w.length >= 5))];
const halves = (m) => { const n = +m.id.slice(1) - 1; if (m.kind === 1) return K1[n].split('|'); if (m.kind === 2) return K2[n]; if (m.kind === 3) return K3[n]; if (m.kind === 4) return K4[n].split(/ and /); const p = K5[n].split('|'); return [p[0], p.at(-1)]; };
const cover = (h, q) => { const W = words(h), Q = new Set(words(q || '')); return W.length ? W.filter((w) => Q.has(w)).length / W.length : 1; };
const arms = {};
for (const f of fs.readdirSync('raw')) { const g = /^([ABC])-p\d\.json$/.exec(f); if (!g) continue; (arms[g[1]] ??= []).push(...JSON.parse(fs.readFileSync('raw/' + f)).items); }
const q = (v, p) => { v = [...v].sort((a, b) => a - b); return v.length ? Math.round(v[Math.ceil(p * v.length) - 1]) : '-'; };
const out = {};
for (const [arm, I] of Object.entries(arms)) {
  const rows = [];
  for (const m of man) {
    const it = I.find((x) => x.id === m.id); if (!it) continue;
    const calls = it.ev.filter((e) => e.k === 'tool'), ans = calls.filter((e) => e.name !== 'not_a_question'), cut = m.end - 300;
    const early = ans.filter((e) => e.t < cut), fin = ans.filter((e) => e.t >= cut), f0 = fin[0];
    const B = arm !== 'A', h = halves(m);
    const r = { id: m.id, kind: m.kind, noise: m.noise, pause: m.nominal.join('/'), calls: calls.map((e) => `${e.name === 'show_answer' ? 'show' : e.name === 'hand_off' ? 'hand' : 'notq'}@${e.t < cut ? 'P' + m.pauses.findIndex(([a, b]) => e.t >= a && e.t < b + 900) : '+' + Math.round(e.t - m.end)}${B ? ':' + (e.args.status || '?')[0] + (e.args.relation || '?')[0] : ''}`).join(' '),
      nEarly: early.length, nEarlyFin: B ? early.filter((e) => e.args.status !== 'unfinished').length : early.length, nEarlyShow: early.filter((e) => e.name === 'show_answer').length,
      missed: !f0, stuck: B && !!f0 && !fin.some((e) => e.args.status === 'finished'), delay: f0 && (!B || f0.args.status === 'finished') ? f0.t - m.end : null,
      extraFinal: Math.max(0, fin.length - 1), firstContinues: B && calls[0]?.args.relation === 'continues' && (m.kind !== 4), spoke: it.ev.some((e) => e.k === 'spoke'), cancel: it.ev.filter((e) => e.k === 'cancel' || e.k === 'interrupted').length,
      cov1: f0 ? cover(h[0], f0.args.question) : null, cov2: f0 ? cover(h[1], f0.args.question) : null };
    // second half joined (kinds 1, 2, 5): one call for the whole, or a final call marked continues (arm A has no mark: its final question field must hold at least half of the first part)
    r.joined = !f0 ? false : !calls.some((e) => e.t < cut) ? r.cov1 >= 0.5 : B ? f0.args.relation === 'continues' : r.cov1 >= 0.5;
    r.combinedText = !!f0 && r.cov1 >= 0.5 && r.cov2 >= 0.5;
    // kind 3: wrongly joined = the second call says continues, or the second question field carries the first question
    r.wrongJoin = m.kind === 3 && !!f0 && ((B && early.length > 0 && f0.args.relation === 'continues') || r.cov1 >= 0.5);
    // policies: what stays on screen
    const want = m.kind === 3 ? 2 : 1;
    const screen = (list, replace) => { const s = []; for (const e of list) { if (replace && e.args.relation === 'continues' && s.length) s[s.length - 1] = e; else s.push(e); } return s; };
    const verdict = (list, replace) => { const s = screen(list, replace); const post = s.filter((e) => e.t >= cut).length; if (!s.length) return 'nothing';
      if (want === 1) return !post ? 'half only' : s.length === 1 ? 'right' : 'extra answer';
      return s.length === 2 && s[0].t < cut && post === 1 ? 'right' : s.length === 1 ? (r.combinedText || (s[0].t >= cut && r.cov1 >= 0.5 && r.cov2 >= 0.5) ? 'one for both' : 'one lost') : 'other'; };
    r.today = verdict(ans, false); if (B) { r.p1 = verdict(ans.filter((e) => e.args.status === 'finished'), false); r.p2 = verdict(ans, true); }
    r.flash = B && screen(ans, true).length < ans.length;
    rows.push(r);
  }
  out[arm] = rows;
  console.log(`\n=== arm ${arm}: ${rows.length} items`);
  for (const k of [1, 2, 3, 4, 5, 0]) {
    const R = rows.filter((r) => !k || r.kind === k); if (!R.length) continue; const n = (p) => R.filter(p).length, D = R.map((r) => r.delay).filter((x) => x != null);
    const tally = (key) => { const t = {}; for (const r of R) t[r[key]] = (t[r[key]] || 0) + 1; return JSON.stringify(t); };
    console.log(`kind ${k || 'all'} n ${R.length} | items with early answer call ${n((r) => r.nEarly > 0)} (status finished: ${n((r) => r.nEarlyFin > 0)}; early show_answer ${n((r) => r.nEarlyShow > 0)}) | finished after end ${D.length}, delay p50/p90/max ${q(D, .5)}/${q(D, .9)}/${q(D, 1)} | missed ${n((r) => r.missed)} stuck-unfinished ${n((r) => r.stuck)} | joined ${n((r) => r.joined)} | final question holds both parts ${n((r) => r.combinedText)} | wrongly joined ${n((r) => r.wrongJoin)} | first call 'continues' ${n((r) => r.firstContinues)} | 2+ final calls ${n((r) => r.extraFinal > 0)} | spoke ${n((r) => r.spoke)} | cancel/interrupt ${n((r) => r.cancel > 0)}`);
    console.log(`     every call shown: ${tally('today')}${arm !== 'A' ? ` | P1: ${tally('p1')} | P2: ${tally('p2')} (replaced on screen ${n((r) => r.flash)})` : ''}`);
  }
  for (const k of [1, 2]) console.log(`kind ${k} early-call items by pause:`, [1200, 1500, 2000, 2500, 3000, 4000].map((p) => { const R = rows.filter((r) => r.kind === k && r.pause === String(p)); return `${p}:${R.filter((r) => r.nEarly).length}(fin ${R.filter((r) => r.nEarlyFin).length})/${R.length}`; }).join(' '));
  console.log('noise items', rows.filter((r) => r.noise).length, 'right under every-call-shown', rows.filter((r) => r.noise && r.today === 'right').length, arm !== 'A' ? `P1 ${rows.filter((r) => r.noise && r.p1 === 'right').length} P2 ${rows.filter((r) => r.noise && r.p2 === 'right').length}` : '', '| quiet items', rows.filter((r) => !r.noise).length, rows.filter((r) => !r.noise && r.today === 'right').length, arm !== 'A' ? `P1 ${rows.filter((r) => !r.noise && r.p1 === 'right').length} P2 ${rows.filter((r) => !r.noise && r.p2 === 'right').length}` : '');
  if (V) for (const r of rows) console.log(r.id, r.pause || '-', r.noise ? 'n' : ' ', '|', r.calls, '| cov', r.cov1?.toFixed(2), r.cov2?.toFixed(2), '| today', r.today, r.p1 ? `p1 ${r.p1} p2 ${r.p2}` : '');
}
fs.writeFileSync('score.json', JSON.stringify(out));
