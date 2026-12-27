// Attribute Live / Groq events to roster ids by play window. Read-only. Usage: node attrib.mjs > data.json
import fs from 'node:fs';
const BASE = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const R = 'electron/test/golden/interview60.runs';
const W = `${BASE}/.claude/worktrees/whole-turn/.claude`;
const runs = [];
const add = (root) => { const d = `${root}/${R}`; if (!fs.existsSync(d)) return;
  for (const n of fs.readdirSync(d)) if (/^2026-1[12]-\d\d/.test(n) && fs.existsSync(`${d}/${n}/interview60.timeline.json`)) runs.push({ name: n, dir: `${d}/${n}` }); };
add(BASE); add(`${W}/wt-guard`); add(`${W}/wt-llama`); add(`${W}/wt-integrate`);
const FW = new Set('a about an and any are as at be been but by can could did do does for from had has have how i if in is it its just like may me might much my of on or our out should so some that the their them then there these they this to um up us was were what when where which who why will with would you your'.split(' '));
const cw = (s) => [...new Set((s.toLowerCase().match(/[a-z][a-z'-]*/g) ?? []).filter((w) => w.length > 1 && !FW.has(w)))];
const out = [];
for (const r of runs) {
  if (!/final|f2-guard|q4-1210|f3-drill|n4-/.test(r.name)) continue;
  const t = JSON.parse(fs.readFileSync(`${r.dir}/interview60.timeline.json`, 'utf8'));
  if (t.items.length !== 47) continue;
  const log = fs.readFileSync(`${r.dir}/natively_debug.log`, 'utf8').split('\n');
  const ev = [];
  for (const l of log) {
    const m = l.match(/^(\S+Z) \[\w+\] (.*)$/); if (!m) continue; const ts = Date.parse(m[1]); const b = m[2]; let k = null, txt = '';
    let x;
    if ((x = b.match(/^\[Main\] Live question \([^)]*\): "(.*)"/))) { k = 'live'; txt = x[1]; }
    else if (/^\[LiveRouter\] ignored fragment/.test(b)) { k = 'frag'; txt = (b.match(/: "(.*)"$/) || [, ''])[1]; }
    else if (/^\[LiveRouter\] kept follow-up/.test(b)) { k = 'kept'; txt = (b.match(/"(.*)"/) || [, ''])[1]; }
    else if (/^\[QuestionDetector\] chip emitted/.test(b)) { k = 'groq'; txt = (b.match(/q="(.*)"/) || [, ''])[1]; }
    if (k) ev.push({ ts, k, txt });
  }
  const items = t.items;
  const rows = items.map((it, i) => {
    const lo = it.playedAt, hi = i + 1 < items.length ? items[i + 1].playedAt : lo + 30000;
    const e = ev.filter((v) => v.ts >= lo && v.ts < hi);
    const qw = cw(it.q);
    const live = e.filter((v) => v.k === 'live'), frag = e.filter((v) => v.k === 'frag'), kept = e.filter((v) => v.k === 'kept');
    const status = live.length || kept.length ? 'reported' : frag.length ? 'filtered' : 'silent';
    const ov = live.length ? Math.max(...live.map((v) => cw(v.txt).filter((w) => qw.includes(w)).length / Math.max(1, qw.length))) : null;
    return { id: it.id, level: it.level, words: it.q.split(/\s+/).length, cwords: qw.length, status, groq: e.some((v) => v.k === 'groq'), overlap: ov,
      fragCw: frag.map((v) => cw(v.txt).length) };
  });
  out.push({ run: r.name, drill: /drill/.test(r.name), rows });
}
console.log(JSON.stringify(out));
