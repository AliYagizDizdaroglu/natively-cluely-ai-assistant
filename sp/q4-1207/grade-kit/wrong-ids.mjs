// List item ids graded wrong per arm (ids only, no text) and ids wrong in both runs of a model. Same classification as tally-lean.
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const H1206 = path.join(HERE, '..', '..', 'q4-1206', 'harness');
const { buildFile } = await import(pathToFileURL(path.join(H1206, 'lib', 'gates.mjs')).href);
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const rosters = J(path.join(H1206, 'data', 'roster.json')), key = J(path.join(HERE, 'blind', 'KEY.json'));
const wrong = {};
for (const [tag, e] of Object.entries(key)) {
  const { classes } = buildFile(rosters[e.roster], J(path.join(HERE, 'grade', 'verdicts', `${tag}.json`)));
  for (const [id, c] of Object.entries(classes)) if (c === 'w') (wrong[e.arm] ??= []).push(id);
}
for (const [a, ids] of Object.entries(wrong).sort()) console.log(a.padEnd(7), ids.sort().join(' '));
const both = (a, b) => (wrong[a] ?? []).filter((id) => (wrong[b] ?? []).includes(id));
console.log('Qwen4 wrong in both runs:', both('Q4-r1', 'Q4-r3').join(' ') || 'none');
console.log('Qwen3.8 wrong in both runs:', both('Q38-r1', 'Q38-r3').join(' ') || 'none');
