// Structure only, never content: where the probe's swap lands in the base user turn. Prints, per line of the base
// user turn, its index, its leading tag (a [BRACKET] tag or a "Header:" word) and its length; then which
// [INTERVIEWER] line the probe's non-global regex replaces (the FIRST), and the index of the LAST one.
//   node probe-base-shape.mjs <prompts.json> [baseId]
import fs from 'node:fs';
const [file, baseId = 'S1Q08F'] = process.argv.slice(2);
const prompts = JSON.parse(fs.readFileSync(file, 'utf8'));
const base = prompts[baseId];
if (!base?.user) { console.log(`no user turn for ${baseId}`); process.exit(2); }
const lines = base.user.split('\n');
const tagOf = (l) => (l.match(/^\s*(\[[A-Z _-]+\])/) ?? l.match(/^\s*([A-Za-z][A-Za-z _-]{0,30}:)/) ?? [null, l.trim() ? '(text)' : '(blank)'])[1];
lines.forEach((l, i) => console.log(`${String(i).padStart(3)}  ${tagOf(l).padEnd(28)} len ${l.length}`));
const iv = lines.map((l, i) => (/^\[INTERVIEWER\]: /.test(l) ? i : -1)).filter((i) => i >= 0);
console.log(`[INTERVIEWER] lines at ${iv.join(', ') || 'none'}; the probe swaps the FIRST (line ${iv[0]}), the last is line ${iv.at(-1)}`);
