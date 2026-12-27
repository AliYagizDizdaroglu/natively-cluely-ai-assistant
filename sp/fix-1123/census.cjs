// Defect census over every stored b1 run: what the listener got (judge.json in-app answers, arms' `spoken`, Live `text`,
// Qwen cleaned pairs). Counts + item ids only, never texts.  node census.cjs [--self-test] [--ids]
const fs = require('fs'), path = require('path');
const R = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant/electron/test/golden/interview60.runs';
// Each class: a test on the spoken text. Spoken = read aloud by the user, so anything a person would not say is a defect.
const C = {
  marker: (t) => /__\s*[A-Za-z]/.test(t),                                   // __CUES__, __SPOKEN ANSWER__, __MORE__ leaks
  backtick: (t) => /`/.test(t),
  boldOrHeading: (t) => /\*\*|^\s{0,3}#{1,6}\s/m.test(t),
  listLine: (t) => /^\s*(?:[-*•]\s|\d+[.)]\s)/m.test(t),
  table: (t) => /^\s*\|.*\|\s*$/m.test(t),
  latex: (t) => /\$[A-Za-z\\{(]|\\(?:frac|sqrt|times|cdot|log|sum|le|ge)\b/.test(t),
  cliFlag: (t) => /(?:^|\s)--?[a-z][a-z0-9-]*(?=[\s,.;:)]|$)/m.test(t) && /(?:^|\s)--[a-z]|(?:^|\s)-[a-z]\b/m.test(t),
  pathOrFile: (t) => /(?:^|\s)(?:\.{0,2}\/)?[\w.-]+\/[\w.-]+\/[\w./-]*|\b[\w-]+\.(?:js|ts|py|json|yaml|yml|sh|txt|md|java|go|rs|cpp|h)\b/.test(t),
  codeCall: (t) => /\b[a-zA-Z_][\w.]*\([^)]{0,40}\)/.test(t),
  codeSymbols: (t) => /[{}]|==|=>|!=|&&|\|\||;\s*$/m.test(t),          // a semicolon only at a line end; mid-sentence ";" is prose
  snakeCase: (t) => /\b[a-z]+_[a-z_]+\b/.test(t),
  metaPreamble: (t) => /^\s*(?:sure|certainly|of course|great question|here(?:'s| is)|as an ai)\b/i.test(t),
  offerQuestion: (t) => /\b(?:would you like|do you want me to|shall i|let me know if)\b/i.test(t),
  over150: (t) => t.trim().split(/\s+/).length > 150,
  empty: (t) => !t.trim(),
  noEndPunct: (t) => !!t.trim() && !/[.!?)"'”]\s*$/.test(t.trim()),
};
if (process.argv.includes('--self-test')) {
  const cases = [['marker', '__SPOKEN ANSWER__\nI would', true], ['marker', 'I use init here', false], ['backtick', 'run `ls`', true],
    ['cliFlag', 'use git reset --hard here', true], ['cliFlag', 'a well-known trade-off', false], ['cliFlag', 'it is -5 degrees', false],
    ['pathOrFile', 'edit src/app/main.ts', true], ['pathOrFile', 'input/output matters', false], ['codeCall', 'call map.get(key)', true],
    ['codeCall', 'it (mostly) works', false], ['snakeCase', 'set max_tokens', true], ['listLine', '1. first\n2. second', true],
    ['listLine', 'I have 2. Then', false], ['latex', 'O(n \\log n)', true], ['latex', 'it costs $5', false], ['noEndPunct', 'and then we', true],
    ['metaPreamble', 'Sure, I would', true], ['codeSymbols', 'if a == b', true], ['codeSymbols', 'I would, yes.', false], ['codeSymbols', 'I cached it; then I measured.', false], ['codeSymbols', 'x = 1;\ny = 2;', true]];
  let bad = 0; for (const [k, t, want] of cases) { const got = C[k](t); if (got !== want) bad++; console.log(got === want ? 'ok ' : 'BAD', k, JSON.stringify(t)); }
  console.log(bad ? `SELF-TEST FAIL ${bad}` : 'SELF-TEST OK'); process.exit(bad ? 1 : 0);
}
const showIds = process.argv.includes('--ids');
const load = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const items = (j) => (Array.isArray(j) ? j : Array.isArray(j && j.items) ? j.items : j && j.items && typeof j.items === 'object' ? Object.values(j.items) : j && typeof j === 'object' ? Object.values(j) : []).filter((x) => x && typeof x === 'object');
const tally = {}; // source -> class -> {n, ids:Set, runs:Set}
const tot = {};
const add = (src, run, id, text) => {
  if (typeof text !== 'string') return;
  tot[src] = (tot[src] || 0) + 1;
  for (const [k, f] of Object.entries(C)) if (f(text)) {
    const s = ((tally[src] = tally[src] || {})[k] = tally[src][k] || { n: 0, ids: [], runs: new Set() });
    s.n++; s.runs.add(run.slice(0, 10)); if (s.ids.length < 12) s.ids.push(run.slice(5, 10) + ':' + id);
  }
};
for (const d of fs.readdirSync(R).filter((x) => /^2026-1[01]-.*b1-(final|smoke)$/.test(x))) {
  const dir = path.join(R, d);
  const jj = load(path.join(dir, 'interview60.judge.json'));
  if (jj) for (const x of items(jj)) add('inapp', d, x.id, x.answer);
  for (const f of fs.readdirSync(dir)) {
    let m;
    if ((m = f.match(/^interview60\.answers\.(gemini.*)\.json$/))) for (const x of items(load(path.join(dir, f)))) add('arm:' + m[1].replace(/gemini-|flash-lite_/g, ''), d, x.id, x.spoken);
    else if (f === 'interview60.answers.router-live.json') for (const x of items(load(path.join(dir, f)))) add('live', d, x.id, x.text);
    else if (f === 'interview60.judge.pairs.qwen-live-shadow-cleaned.json') for (const x of items(load(path.join(dir, f)))) add('qwenClean', d, x.id, x.answer ?? x.spoken ?? x.text);
  }
}
for (const src of Object.keys(tot)) {
  console.log(`\n== ${src} (${tot[src]} answers)`);
  for (const [k, s] of Object.entries(tally[src] || {}).sort((a, b) => b[1].n - a[1].n))
    console.log(`  ${k.padEnd(13)} ${String(s.n).padStart(4)}  runs ${s.runs.size}${showIds ? '  ' + s.ids.join(' ') : ''}`);
}
