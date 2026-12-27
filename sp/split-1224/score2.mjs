// node score2.mjs [v] : today's app (replayed) beside 4 Live prompt B with policies P1, P2, P3, with the text check. Ids and counts only. Writes score2.json.
// One-question kinds (1,2,4,5,6): right = one answer on screen holding every part; two = two or more answers; lost = nothing, or a part is missing.
// Two-question kinds (3,7): right = two answers; lost = joined or one missing; two column there = more than two. early = an answer on screen before the true end.
import fs from 'node:fs'; import { K1, K2, K3, K4, K5, K6, K7 } from './items.mjs'; import { replayAll } from './e/replay.mjs';
const man = JSON.parse(fs.readFileSync('clips/manifest.json')).filter((m) => !m.tune), V = process.argv[2] === 'v';
const tok = (s) => (s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(Boolean);
const tri = (h, q) => { const a = tok(h), Q = ` ${tok(q).join(' ')} `; let n = 0, hit = 0; for (let i = 0; i + 3 <= a.length; i++) { n++; if (Q.includes(` ${a.slice(i, i + 3).join(' ')} `)) hit++; } return n ? hit / n : 1; };
const wd = (h, q) => { const W = [...new Set(tok(h).filter((w) => w.length >= 5))], Q = new Set(tok(q)); return W.length ? W.filter((w) => Q.has(w)).length / W.length : 1; };
const halves = (m) => { const n = +m.id.slice(1) - 1; if (m.kind === 1) return K1[n].split('|'); if (m.kind === 2) return K2[n]; if (m.kind === 3) return K3[n]; if (m.kind === 4) return K4[n].split(/ and /); if (m.kind === 5) { const p = K5[n].split('|'); return [p[0], p.at(-1)]; } return m.kind === 6 ? K6[n] : K7[n]; };
// calibrated on the four fields the reviewer saw drop the first half (C01 C04 C08 C10 fail, C06 C11 pass); not applied to long questions (kind 5), whose field is a summary
const holds = (h, q) => tri(h, q) >= 0.5 || wd(h, q) >= 0.8, holdsApp = (h, q) => tri(h, q) >= 0.3 || wd(h, q) >= 0.5;
const two = (m) => m.kind === 3 || m.kind === 7;
const verdict = (m, screen, ok) => { if (two(m)) return screen.length === 2 ? 'right' : screen.length > 2 ? 'two' : 'lost'; const h = halves(m);
  if (!screen.length || !h.every((x) => ok(x, screen.map((s) => s.text)))) return 'lost'; return screen.length === 1 ? 'right' : 'two'; };
const B = new Map(); for (const f of fs.readdirSync('raw')) if (/^B-p\d\.json$/.test(f)) for (const i of JSON.parse(fs.readFileSync('raw/' + f)).items) B.set(i.id, i);
const app = replayAll(), yes = replayAll({ rule: () => true }), rows = [];
// appYes = the same replay with a detector that accepts every turn (the everyday detector is a model, not the text rule): brackets how much the rule decides
for (const m of man) {
  const cut = m.end - 300, h = halves(m), row = { id: m.id, kind: m.kind, noise: m.noise };
  const okB = (x, texts) => m.kind === 5 || texts.some((t) => holds(x, t)), okApp = (x, texts) => holdsApp(x, texts.join(' '));
  const a = app[m.id]; if (a) row.app = { v: verdict(m, a.screen, okApp), early: a.all.some((s) => s.t < cut), answers: a.screen.length, sends: a.all.length };
  const y = yes[m.id]; if (y) row.appYes = { v: verdict(m, y.screen, okApp), early: y.all.some((s) => s.t < cut) };
  const it = B.get(m.id);
  if (it) { const calls = it.ev.filter((e) => e.k === 'tool').map((e) => ({ t: e.t, ans: e.name !== 'not_a_question', fin: e.args.status !== 'unfinished', cont: e.args.relation === 'continues', text: e.args.question || '' }));
    const ans = calls.filter((c) => c.ans), early = (l) => l.some((c) => c.shownAt < cut);
    const run = (list, replace) => { const s = []; for (const c of list) { const x = { ...c, shownAt: c.t }; if (replace && c.cont && s.length) s[s.length - 1] = x; else s.push(x); } return s; };
    const p1l = ans.filter((c) => c.fin).map((c) => ({ ...c, shownAt: c.t })), p2 = run(ans, true);
    // P3: hold an unfinished answer (4 s at most); after a shown finished half, a `continues` answer is added below it (one joined answer)
    const p3 = (limit) => { const s = []; let held = null, released = 0; const show = (c, at) => s.push({ text: c.text, parts: [c.text], shownAt: at });
      const release = (c, at) => { if (c.cont && s.length && released) s.at(-1).parts.push(c.text); else show(c, at); released++; };
      for (const c of calls) { if (held && c.t - held.t > limit) { release(held, held.t + limit); held = null; }
        if (!c.ans) continue;
        if (!c.fin) { if (held && !c.cont) show(held, c.t); held = c; continue; }
        if (held) { const h0 = held; held = null; if (!c.cont) { show(h0, c.t); show(c, c.t); } else if (s.length && (h0.cont || released)) s.at(-1).parts.push(c.text); else show(c, c.t); continue; }
        if (c.cont && s.length) s.at(-1).parts.push(c.text); else show(c, c.t); }
      if (held) release(held, held.t + limit);
      return { s: s.map((x) => ({ shownAt: x.shownAt, text: x.parts.join(' ') })), released }; };
    const l = p3(4000), inf = p3(Infinity);
    row.p1 = { v: verdict(m, p1l, okB), early: early(p1l) }; row.p2 = { v: verdict(m, p2, okB), early: early(run(ans, false)) };
    row.p3 = { v: verdict(m, l.s, okB), early: early(l.s), released: l.released }; row.p3s = { v: verdict(m, inf.s, okB), early: early(inf.s) };
    const last = ans.filter((c) => c.t >= cut)[0], earlier = calls.some((c) => c.t < cut);
    row.rel = !two(m) ? !!last && (!earlier || last.cont) : !!last && earlier && last.cont;
    row.relText = !two(m) ? row.rel && (m.kind === 5 || h.every((x) => holds(x, last.text))) : row.rel; }
  rows.push(row);
}
fs.writeFileSync('score2.json', JSON.stringify(rows));
const names = { 1: '1 split, unfinished', 2: '2 split, "And" second', 3: '3 two separate', 4: '4 one breath', 5: '5 long', 6: '6 D split, no "And"', 7: '7 D same topic' };
console.log('items', rows.length, 'app replayed', rows.filter((r) => r.app).length, 'B', rows.filter((r) => r.p1).length);
console.log('cells: right/two/lost/early');
for (const k of [1, 2, 3, 4, 5, 6, 7, 0, 'A60']) { const R = rows.filter((r) => k === 0 ? true : k === 'A60' ? r.kind <= 5 : r.kind === k);
  const c = (key) => { const X = R.map((r) => r[key]).filter(Boolean), n = (v) => X.filter((x) => x.v === v).length; return `${n('right')}/${n('two')}/${n('lost')}/${X.filter((x, i) => x.early && !two(R[i])).length}`; };
  console.log(`${k === 0 ? 'all 84' : k === 'A60' ? 'first 60' : names[k]} (n ${R.length}) | app ${c('app')} | app, detector says yes ${c('appYes')} | P1 ${c('p1')} | P2 ${c('p2')} | P3 ${c('p3')} | P3 silence-timer ${c('p3s')}`); }
for (const k of [1, 2, 3, 4, 5, 6, 7]) { const R = rows.filter((r) => r.kind === k && r.p1); console.log(`kind ${k} ${two({ kind: k }) ? 'wrongly joined' : 'joined'}: by relation ${R.filter((r) => r.rel).length}/${R.length}, with text check ${R.filter((r) => r.relText).length}/${R.length}`); }
console.log('P3 held answers released by the 4 s limit: items', rows.filter((r) => r.p3?.released).map((r) => r.id).join(' '));
for (const key of ['app', 'appYes', 'p1', 'p2', 'p3']) console.log(key, 'not right:', rows.filter((r) => r[key] && r[key].v !== 'right').map((r) => `${r.id}:${r[key].v}`).join(' '));
if (V) for (const r of rows) console.log(r.id, r.app ? `app ${r.app.v} ans ${r.app.answers} sends ${r.app.sends} early ${r.app.early}` : '');
