// Replay the shipped verbal filter chain, stage by stage, over saved raw model outputs (flight arm files).
// Counts how often each stage changes the text. Prints ids and counts only, never answer text.
// Usage: node replay.mjs --since 2026-10-01 <runsDir>...   |   node replay.mjs --calibrate
import fs from 'fs'; import path from 'path';
import * as F from './filters.mjs';

async function* chunks(s, n = 7) { for (let i = 0; i < s.length; i += n) yield s.slice(i, i + n); }
async function drain(g) { let o = ''; for await (const c of g) o += c; return o; }
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const sentinelStrip = (s) => s.replace(/^__model_source:[^_]*__/, '');

const STAGES = [
  ['cueBlock', (g) => F.stripCueBlock(g, () => {})],
  ['codeFences+backticks', (g) => F.filterCodeFences(g)],
  ['verbalLines(list/drop/rewrite)', (g) => F.filterVerbalLines(g)],
  ['offersBlock', (g) => F.stripSuggestionBlock(g, () => {})],
  ['spokenNotation', (g) => F.stripSpokenNotation(g)],
  ['unknownMarkers', (g) => F.stripUnknownMarkers(g)],
  ['wordCap200', (g) => F.cutAtWordBudget(g, { ...F.SPOKEN_WORD_GUARD })],
];

async function run(raw) {
  let cur = sentinelStrip(raw); const fired = [];
  for (const [name, f] of STAGES) {
    const out = await drain(f(chunks(cur)));
    if (norm(out) !== norm(cur)) fired.push(name);
    cur = out;
  }
  return { fired, out: cur };
}

if (process.argv.includes('--calibrate')) {
  const cases = {
    cueBlock: '__CUES__\n1| alpha beta\n2| gamma delta\n\nThe answer is here and it is plain.',
    'codeFences+backticks': 'Use the `map` call here, it is simple and fast enough.',
    'verbalLines(list/drop/rewrite)': '1. First point is plain prose.\n2. Second point is plain too.',
    offersBlock: 'The answer is plain prose.\n__MORE__\n1| trade-offs of the approach',
    spokenNotation: 'It runs in **linear** time, which is fine for us here.',
    unknownMarkers: 'The answer __ANS__ is plain prose here.',
    wordCap200: Array.from({ length: 60 }, (_, i) => `Sentence number ${i} has five words.`).join(' '),
    none: 'A plain spoken answer with nothing to strip at all.',
  };
  for (const [want, raw] of Object.entries(cases)) { const r = await run(raw); console.log(want.padEnd(32), '->', r.fired.join(',') || '(none)'); }
  process.exit(0);
}

const since = process.argv[process.argv.indexOf('--since') + 1];
const roots = process.argv.slice(2).filter((a, i, all) => a !== '--since' && all[i - 1] !== '--since');
const counts = Object.fromEntries(STAGES.map(([n]) => [n, 0])); const byModel = {};
let n = 0, match = 0, compared = 0; const ex = Object.fromEntries(STAGES.map(([n]) => [n, []]));
for (const r of roots) for (const d of fs.readdirSync(r).sort()) {
  if (!/^\d{4}-\d\d-\d\dT/.test(d) || d.slice(0, 10) < since) continue;
  const p = path.join(r, d); if (!fs.statSync(p).isDirectory()) continue;
  for (const f of fs.readdirSync(p)) {
    if (!/^interview60\.answers\..*\.json$/.test(f) || /router-/.test(f)) continue;
    const arr = JSON.parse(fs.readFileSync(path.join(p, f), 'utf8'));
    for (const a of Array.isArray(arr) ? arr : Object.values(arr)) {
      if (typeof a.raw !== 'string' || !a.raw) continue;
      n++; const r2 = await run(a.raw);
      const m = (a.model || f).replace(/^interview60\.answers\.|\.json$/g, '');
      byModel[m] ??= { n: 0 }; byModel[m].n++;
      for (const s of r2.fired) { counts[s]++; byModel[m][s] = (byModel[m][s] || 0) + 1; if (ex[s].length < 6) ex[s].push(`${d.slice(0, 10)}/${a.id}`); }
      if (typeof a.spoken === 'string') { compared++; if (norm(a.spoken) === norm(r2.out)) match++; }
    }
  }
}
console.log(`raw answers replayed: ${n} (since ${since}); replay output == saved spoken: ${match}/${compared}`);
for (const [s, c] of Object.entries(counts)) console.log(s.padEnd(32), String(c).padStart(5), `${(100 * c / n).toFixed(1)}%`, ex[s].join(' '));
console.log('by model:'); for (const [m, v] of Object.entries(byModel)) console.log(' ', m, JSON.stringify(v));
