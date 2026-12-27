// q4-1207 lean tally. Verdicts -> per arm and roster: acceptable / weak / wrong / hole, with q4-1206's classification (gates.mjs classOf via buildFile:
// acceptable = correctness 2 and on_topic 2; wrong = either 0; weak = the rest). A hole (answer not delivered, never graded) counts as not acceptable.
// Then Qwen4 vs Qwen3.8: mean acceptable over the 2 runs, paired difference, run-to-run noise |r1 - r3| per model. Numbers only.
// usage: node tally-lean.mjs      (reads blind/KEY.json, grade/verdicts/*.json; writes tally-lean.json)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const H1206 = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1206/harness';
const { ROSTERS, buildFile } = await import(pathToFileURL(`${H1206}/lib/gates.mjs`).href);
const ARMS = ['Q38-r1', 'Q38-r3', 'Q4-r1', 'Q4-r3', 'GEM'];

export function tallyLean({ rosters, key, verdicts }) {
  const arms = {}, seen = new Set();
  for (const [tag, e] of Object.entries(key)) {
    if (!ARMS.includes(e.arm) || !ROSTERS.includes(e.roster)) throw new Error(`KEY ${tag}: unknown arm/roster ${e.arm}/${e.roster}`);
    const dup = `${e.arm}/${e.roster}`; if (seen.has(dup)) throw new Error(`KEY: two files for ${dup}`); seen.add(dup);
    if (!verdicts[tag]) throw new Error(`ungraded: no verdicts for ${tag} (${dup})`);
    const ids = rosters[e.roster].ids, holes = e.holes ?? [];
    for (const h of holes) if (!ids.includes(h)) throw new Error(`KEY ${tag}: hole ${h} is not in roster ${e.roster}`);
    for (const h of holes) if (h in verdicts[tag]) throw new Error(`${tag}: verdict for ${h}, which was a hole (never sent)`);
    const { classes, missing } = buildFile(rosters[e.roster], verdicts[tag]);   // throws on an unknown id or an unreadable verdict
    const ungraded = Object.keys(missing).filter((id) => !holes.includes(id));
    if (ungraded.length) throw new Error(`${tag} (${dup}): no verdict for answered item(s) ${ungraded}`);
    const v = Object.values(classes);
    ((arms[e.arm] ??= {})[e.roster] = { n: ids.length, acceptable: v.filter((c) => c === 'g').length, weak: v.filter((c) => c === 'k').length, wrong: v.filter((c) => c === 'w').length, hole: holes.length });
  }
  for (const a of ARMS) for (const r of ROSTERS) if (!arms[a]?.[r]) throw new Error(`KEY has no file for ${a}/${r}`);
  for (const a of ARMS) arms[a].ALL = Object.fromEntries(['n', 'acceptable', 'weak', 'wrong', 'hole'].map((f) => [f, ROSTERS.reduce((s, r) => s + arms[a][r][f], 0)]));
  const paired = {};
  for (const r of [...ROSTERS, 'ALL']) {
    const acc = (a) => arms[a][r].acceptable, wr = (a) => arms[a][r].wrong;
    const q4Mean = (acc('Q4-r1') + acc('Q4-r3')) / 2, q38Mean = (acc('Q38-r1') + acc('Q38-r3')) / 2;
    paired[r] = { n: arms['Q4-r1'][r].n, q4Mean, q38Mean, diff: q4Mean - q38Mean, noiseQ4: Math.abs(acc('Q4-r1') - acc('Q4-r3')), noiseQ38: Math.abs(acc('Q38-r1') - acc('Q38-r3')),
      wrongQ4Mean: (wr('Q4-r1') + wr('Q4-r3')) / 2, wrongQ38Mean: (wr('Q38-r1') + wr('Q38-r3')) / 2 };
  }
  return { arms, paired, wrongPerArm: Object.fromEntries(ARMS.map((a) => [a, arms[a].ALL.wrong])) };
}

export function formatTally(t) {
  const out = ['arm      roster   n   acceptable weak wrong hole'];
  for (const a of ARMS) for (const r of [...ROSTERS, 'ALL']) { const c = t.arms[a][r]; out.push(`${a.padEnd(8)} ${r.padEnd(6)} ${String(c.n).padStart(3)} ${String(c.acceptable).padStart(10)} ${String(c.weak).padStart(4)} ${String(c.wrong).padStart(5)} ${String(c.hole).padStart(4)}`); }
  out.push('', 'Qwen4 vs Qwen3.8 (acceptable, mean of 2 runs; noise = |r1 - r3| of the same model)', 'roster   n   Q4mean Q38mean  diff  noiseQ4 noiseQ38 wrongQ4 wrongQ38');
  for (const [r, p] of Object.entries(t.paired)) out.push(`${r.padEnd(6)} ${String(p.n).padStart(3)} ${p.q4Mean.toFixed(1).padStart(8)} ${p.q38Mean.toFixed(1).padStart(7)} ${p.diff.toFixed(1).padStart(5)} ${String(p.noiseQ4).padStart(8)} ${String(p.noiseQ38).padStart(8)} ${p.wrongQ4Mean.toFixed(1).padStart(7)} ${p.wrongQ38Mean.toFixed(1).padStart(7)}`);
  out.push('', 'wrong answers per arm (graded wrong, holes excluded): ' + ARMS.map((a) => `${a} ${t.wrongPerArm[a]}`).join(', '));
  return out.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const vdir = path.join(HERE, 'grade', 'verdicts'), verdicts = {};
  if (fs.existsSync(vdir)) for (const f of fs.readdirSync(vdir).filter((x) => x.endsWith('.json'))) verdicts[f.replace(/\.json$/, '')] = J(path.join(vdir, f));
  const t = tallyLean({ rosters: J(`${H1206}/data/roster.json`), key: J(path.join(HERE, 'blind', 'KEY.json')), verdicts });
  fs.writeFileSync(path.join(HERE, 'tally-lean.json'), JSON.stringify(t, null, 1));
  console.log(formatTally(t));
}
