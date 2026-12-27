// Drop filterVerbalLines from the lab harnesses that load MAIN's built chain (deleted in MAIN dc2dd09d).
// Backs up each file to <file>.pre-linefilter-removal first. Fails loudly if a file still mentions it afterwards.
const fs = require('fs'); const path = require('path');
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const files = ['bq-1204/lib/app-chain.mjs', 'q4-1206/harness/lib/app-chain.mjs', 'q4-1210/night/lib/app-chain.mjs', 'lv-1205/lib/app-filter.mjs', 'et10/et-extract.mjs'];
const edits = [
  ['filterVerbalLines(filterCodeFences(stripCueBlock(gen(), (c) => { cues = c; })))', 'filterCodeFences(stripCueBlock(gen(), (c) => { cues = c; }))'],
  ['V.filterVerbalLines(V.filterCodeFences(src))', 'V.filterCodeFences(src)'],
  ['filterVerbalLines(filterCodeFences(gen()))', 'filterCodeFences(gen())'],
  ["'filterVerbalLines', ", ''],
  ['filterVerbalLines, ', ''],
  [' -> filterVerbalLines', ''],
];
for (const f of files) {
  const p = path.join(SP, f); let s = fs.readFileSync(p, 'utf8');
  fs.writeFileSync(p + '.pre-linefilter-removal', s);
  for (const [a, b] of edits) s = s.split(a).join(b);
  fs.writeFileSync(p, s);
  const left = s.split('\n').map((l, i) => [i + 1, l]).filter(([, l]) => l.includes('filterVerbalLines'));
  console.log(f, left.length ? 'STILL MENTIONS at lines ' + left.map(([i]) => i).join(',') : 'clean');
}
