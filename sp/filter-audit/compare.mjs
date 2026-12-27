// BEFORE vs AFTER: old chain (old bundle, with the line filter) vs new chain (new branch bundle, without it),
// over every saved raw output since a date. Counts and ids only.
import fs from 'fs'; import path from 'path';
import * as O from './filters.mjs';
import * as N from './filters-new.mjs';
async function* chunks(s, n = 7) { for (let i = 0; i < s.length; i += n) yield s.slice(i, i + n); }
async function drain(g) { let o = ''; for await (const c of g) o += c; return o; }
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const pre = (s) => s.replace(/^__model_source:[^_]*__/, '');
const oldChain = (raw) => O.cutAtWordBudget(O.stripUnknownMarkers(O.stripSpokenNotation(O.stripSuggestionBlock(O.filterVerbalLines(O.filterCodeFences(O.stripCueBlock(chunks(pre(raw)), () => {}))), () => {}))), { ...O.SPOKEN_WORD_GUARD });
const newChain = (raw) => N.cutAtWordBudget(N.stripUnknownMarkers(N.stripSpokenNotation(N.stripSuggestionBlock(N.filterCodeFences(N.stripCueBlock(chunks(pre(raw)), () => {})), () => {}))), { ...N.SPOKEN_WORD_GUARD });
if ('filterVerbalLines' in N) { console.log('ERROR: new bundle still exports filterVerbalLines'); process.exit(1); }
const since = process.argv[2]; const roots = process.argv.slice(3);
let n = 0, same = 0; const diff = [];
for (const r of roots) for (const d of fs.readdirSync(r).sort()) {
  if (!/^\d{4}-\d\d-\d\dT/.test(d) || d.slice(0, 10) < since) continue;
  const p = path.join(r, d); if (!fs.statSync(p).isDirectory()) continue;
  for (const f of fs.readdirSync(p)) {
    if (!/^interview60\.answers\..*\.json$/.test(f) || /router-/.test(f)) continue;
    const arr = JSON.parse(fs.readFileSync(path.join(p, f), 'utf8'));
    for (const a of Array.isArray(arr) ? arr : Object.values(arr)) {
      if (!a || typeof a.raw !== 'string' || !a.raw) continue;
      n++;
      const o = await drain(oldChain(a.raw)), w = await drain(newChain(a.raw));
      if (norm(o) === norm(w)) same++; else diff.push(`${d.slice(0, 10)}/${f.replace(/^interview60\.answers\.|\.json$/g, '')}/${a.id} words ${norm(o).split(' ').length}->${norm(w).split(' ').length}`);
    }
  }
}
console.log(`since ${since}: ${n} raw outputs; identical spoken text old vs new: ${same}/${n}; differ: ${diff.length}`);
for (const x of diff.slice(0, 20)) console.log('  ', x);
