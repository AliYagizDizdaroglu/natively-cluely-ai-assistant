// Aggregates preview-pull: share of the preview's own topic words that reappear in the answer, by parent presence and
// grade, against a CONTROL (the same answer scored against another follow-up's preview from the same run), so answer
// length and generic tech vocabulary are netted out. Counts only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const G = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden';
const S50 = (await import(pathToFileURL(`${G}/scenario50.questions.mjs`).href)).SCENARIO50;
const H40 = (await import(pathToFileURL(`${G}/holdout40.questions.mjs`).href)).HOLDOUT40;
const rows = JSON.parse(fs.readFileSync(path.join(HERE, 'followup-map.json'), 'utf8'));
const STOP = new Set('the a an and or of to in on for is are be it that this with as at by from you your how what when where which would should can could do does if then than its their there will we i our not but so into about one each any all more most also over use using'.split(' '));
const toks = (s) => (s.toLowerCase().match(/[a-z][a-z0-9]+/g) ?? []).filter((w) => !STOP.has(w) && w.length > 3);
const RUNS = fs.readdirSync(path.join(G, 'interview60.runs'));
const runDir = (run) => path.join(G, 'interview60.runs', RUNS.find((d) => d.endsWith('-' + run)));
const cache = new Map();
const load = (f) => { if (!cache.has(f)) cache.set(f, JSON.parse(fs.readFileSync(f, 'utf8'))); return cache.get(f); };
const recs = [];
for (const r of rows) {
    const roster = r.id.startsWith('R') ? H40 : S50;
    const f = roster.find((x) => x.id === r.id), p = roster.find((x) => x.id === f.chain);
    const u = load(path.join(runDir(r.run), 'interview60.prompts.json'))?.[r.id]?.user;
    if (!u || r.grade === '-') continue;
    const i = u.indexOf('PREVIOUS RESPONSES'), j = u.indexOf('INTERVIEWER JUST SAID:');
    if (i < 0) continue;
    const excl = new Set([...toks(f.q), ...toks(p.q), 'previous', 'responses', 'avoid', 'repetition']);
    const pv = [...new Set(toks(u.slice(i, j > i ? j : undefined)))].filter((w) => !excl.has(w));
    const ans = load(path.join(runDir(r.run), 'interview60.judge.pairs.json')).items.filter((a) => a.id === r.id).map((a) => a.answer ?? '').join(' ');
    recs.push({ run: r.run, id: r.id, grade: r.grade, absent: r.parentCoverInTranscript < 0.5, pv, aw: new Set(toks(ans)), excl });
}
const share = (pv, aw, excl) => { const q = pv.filter((w) => !excl.has(w)); return q.length ? q.filter((w) => aw.has(w)).length / q.length : null; };
const med = (a) => { const x = a.filter((v) => v !== null).sort((m, n) => m - n); return x.length ? x[Math.floor(x.length / 2)] : null; };
const pct = (v) => (v === null ? '-' : `${Math.round(100 * v)}%`);
for (const r of recs) {
    r.own = share(r.pv, r.aw, r.excl);
    const others = recs.filter((o) => o.run === r.run && o.id !== r.id);
    r.ctl = med(others.map((o) => share(o.pv, r.aw, r.excl)));
    r.lift = r.own !== null && r.ctl !== null ? r.own - r.ctl : null;
}
const out = [];
for (const absent of [false, true]) for (const g of ['A', 'w', 'X']) {
    const s = recs.filter((r) => r.absent === absent && r.grade === g);
    if (!s.length) continue;
    out.push(`parent ${absent ? 'ABSENT ' : 'present'} grade ${g}: n ${String(s.length).padStart(3)}  own ${pct(med(s.map((r) => r.own)))}  control ${pct(med(s.map((r) => r.ctl)))}  lift ${pct(med(s.map((r) => r.lift)))}`);
}
out.push('', 'per row, parent absent, sorted by lift:');
for (const r of recs.filter((x) => x.absent).sort((a, b) => (b.lift ?? -9) - (a.lift ?? -9))) out.push(`  ${r.run} ${r.id.padEnd(7)} ${r.grade} own ${pct(r.own)} ctl ${pct(r.ctl)} lift ${pct(r.lift)}`);
fs.writeFileSync(path.join(HERE, 'preview-pull-agg.out.txt'), out.join('\n') + '\n');
console.log(out.slice(0, 8).join('\n'));
const grades = [...new Set(recs.map((r) => r.grade))];
console.log('grades seen', grades.join(','), 'recs', recs.length);
