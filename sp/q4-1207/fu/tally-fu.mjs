// q4-1207 fu tally (PREREG.md primary rule: PASS if W4 <= W38 + 4). Classes via gates.mjs buildFile over the follow-up-only roster;
// holes (in KEY) are reported separately and are not wrong. Refuses if any of the 16 verdict files is missing. Prints numbers and ids only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const H = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1206/harness';
const { buildFile } = await import(pathToFileURL(path.join(H, 'lib', 'gates.mjs')).href);
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const all = J(path.join(H, 'data', 'roster.json')), key = J(path.join(HERE, 'blind', 'KEY.json'));
if (Object.keys(key).length !== 16) throw new Error(`REFUSED: KEY has ${Object.keys(key).length} files, expected 16`);
// REVIEW 6: exactly 4 runs x 2 rosters per model
for (const m of ['B', 'Q']) for (let r = 1; r <= 4; r++) for (const ro of ['h40d', 's50m']) {
  const n = Object.values(key).filter((e) => e.model === m && e.repeat === r && e.roster === ro).length;
  if (n !== 1) throw new Error(`REFUSED: KEY has ${n} files for ${m} r${r} ${ro}, expected 1`);
}
const S = {}, wrongIds = {};
let total = 0;
for (const [tag, e] of Object.entries(key)) {
  const vf = path.join(HERE, 'grade', 'verdicts', `${tag}.json`);
  if (!fs.existsSync(vf)) throw new Error(`REFUSED (INCOMPLETE): no verdicts for ${tag}`);
  const holes = new Set(e.holes);
  const roster = { ...all[e.roster], ids: all[e.roster].ids.filter((id) => /F$/.test(id) && !holes.has(id)) };
  const { classes, missing } = buildFile(roster, J(vf));
  // REVIEW 1: an answered id without a verdict is refused, never dropped (buildFile only lists it in `missing`)
  const miss = Object.keys(missing ?? {}); if (miss.length) throw new Error(`REFUSED (INCOMPLETE): ${tag} has no verdict for ${miss.join(' ')}`);
  if (Object.keys(classes).length + holes.size !== all[e.roster].ids.filter((id) => /F$/.test(id)).length) throw new Error(`REFUSED: ${tag} does not account for every follow-up`);
  total += Object.keys(classes).length + holes.size;
  const s = (S[e.arm] ??= { g: 0, k: 0, w: 0, hole: 0, model: e.model });
  s.hole += holes.size;
  for (const [id, c] of Object.entries(classes)) { s[c]++; if (c === 'w') (wrongIds[e.model] ??= []).push(`${id}@r${e.repeat}`); }
}
const sum = (m, f) => Object.values(S).filter((s) => s.model === m).reduce((a, s) => a + s[f], 0);
for (const a of Object.keys(S).sort()) console.log(a.padEnd(7), `acceptable ${S[a].g}  weak ${S[a].k}  wrong ${S[a].w}  holes ${S[a].hole}  (n ${S[a].g + S[a].k + S[a].w + S[a].hole})`);
const W4 = sum('B', 'w'), W38 = sum('Q', 'w'), N = total / 2;
if (total !== 248) throw new Error(`REFUSED: ${total} answers accounted for, expected 248`);
// REVIEW 2: wrong + holes reported beside the deciding number (not deciding)
console.log(`Qwen4 : acceptable ${sum('B', 'g')}/${N}  wrong ${W4}  holes ${sum('B', 'hole')}  wrong+holes ${W4 + sum('B', 'hole')}`);
console.log(`Qwen38: acceptable ${sum('Q', 'g')}/${N}  wrong ${W38}  holes ${sum('Q', 'hole')}  wrong+holes ${W38 + sum('Q', 'hole')}`);
for (const m of ['B', 'Q']) { const ids = (wrongIds[m] ?? []).sort(); const per = {}; for (const x of ids) { const id = x.split('@')[0]; per[id] = (per[id] ?? 0) + 1; } console.log(m === 'B' ? 'Qwen4  wrong:' : 'Qwen38 wrong:', ids.join(' ') || 'none', '| wrong in >=2 runs:', Object.entries(per).filter(([, n]) => n >= 2).map(([id, n]) => `${id}x${n}`).join(' ') || 'none'); }
console.log(`PRIMARY RULE: W4 ${W4} <= W38 ${W38} + 4 = ${W38 + 4} ? ${W4 <= W38 + 4 ? 'PASS' : 'FAIL'}`);
