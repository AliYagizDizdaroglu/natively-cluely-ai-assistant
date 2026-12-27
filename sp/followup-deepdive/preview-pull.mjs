// Does the PREVIOUS RESPONSES preview pull follow-ups toward the previous answer's opening topic?
// For every captured follow-up prompt in the scenario50/holdout runs: is the parent QUESTION in the prompt (roster-word
// cover of the INTERVIEWER lines), is a preview block present, and how many of the preview's content words reappear in
// the in-app answer vs in the follow-up question itself. Prints ids, flags and counts only (no prompt or answer text).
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
const out = [];
const cache = new Map();
const load = (f) => { if (!cache.has(f)) cache.set(f, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null); return cache.get(f); };
let n = 0;
for (const r of rows) {
    const roster = r.id.startsWith('R') ? H40 : S50;
    const f = roster.find((x) => x.id === r.id);
    const p = roster.find((x) => x.id === f.chain);
    const prompts = load(path.join(runDir(r.run), 'interview60.prompts.json'));
    const pairs = load(path.join(runDir(r.run), 'interview60.judge.pairs.json'));
    const u = prompts?.[r.id]?.user;
    if (!u) continue;
    const i = u.indexOf('PREVIOUS RESPONSES');
    const j = u.indexOf('INTERVIEWER JUST SAID:');
    const prev = i >= 0 ? u.slice(i, j > i ? j : undefined) : '';
    const fq = new Set(toks(f.q)), pq = new Set(toks(p.q));
    // preview words that are NOT in the follow-up question and NOT in the parent question: the answer's own topic words
    const pv = [...new Set(toks(prev))].filter((w) => !fq.has(w) && !pq.has(w) && !['previous', 'responses', 'avoid', 'repetition'].includes(w));
    const ans = pairs.items.filter((a) => a.id === r.id).map((a) => a.answer ?? '').join(' ');
    const aw = new Set(toks(ans));
    const hit = pv.filter((w) => aw.has(w)).length;
    out.push(`${r.run.slice(-5)} ${r.id.padEnd(7)} grade ${r.grade} parentAbsent ${r.parentCoverInTranscript < 0.5 ? 'Y' : 'n'} preview ${prev.length ? 'Y' : 'n'} pvWords ${pv.length} inAnswer ${hit} (${pv.length ? Math.round(100 * hit / pv.length) : 0}%) ansWords ${aw.size}`);
    n++;
}
fs.writeFileSync(path.join(HERE, 'preview-pull.out.txt'), out.join('\n') + '\n');
console.log(`rows ${n}`);
