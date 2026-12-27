// q4-1207 night: blind export of arm G (adapted from fu/export-fu.mjs). 14 pairs files through the same judge --answers --export path
// (realJudgeExport, imported from grade-kit/export-lean.mjs):
//   fu   : out/g-fu1..4  x {h40d, s50m}, the follow-up ids only            = 8 files
//   full : out/g-full1,2 x {b1, h40d, s50m}, every id of the roster        = 6 files   (repeat 1 and 3)
// Random 6-hex tags are the only names a grader sees (grade/export, grade/answers); tag -> run goes to blind/KEY.json (outside grade/).
// One seeded order for all 14 -> grade/order.json. Refuses on: an existing KEY, a run file that is missing or not complete, a wrong model or
// repeat for its slot, an id set that differs from the roster (31 follow-ups / 126 questions), a pairs file with the wrong item count.
// Prints counts only. usage: node export-g.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { realJudgeExport } from '../grade-kit/export-lean.mjs';
import { rng } from 'file:///C:/Users/sotka/OneDrive/Masa%C3%BCst%C3%BC/natively-lab/sp/q4-1206/harness/lib/stats.mjs';
import { FU_RUNS, FULL_RUNS } from './run-g.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const H = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1206/harness';
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const RR = ['h40d', 's50m'], FULL_RR = ['b1', 'h40d', 's50m'];
export const SEED = 12073;   // fu/export-fu.mjs used 12071, the IQ3_XXS arm 12072

export function exportG({ root = HERE, all, questions, judgeExport = realJudgeExport, seed = SEED, fuN = 31, fullN = 126, newTag: tagGen }) {
  const keyPath = path.join(root, 'blind', 'KEY.json');
  if (fs.existsSync(keyPath)) throw new Error(`REFUSED: ${keyPath} exists (blind tags are never regenerated)`);
  const fu = Object.fromEntries(FULL_RR.map((r) => [r, all[r].ids.filter((id) => /F$/.test(id))]));
  const nFu = FULL_RR.reduce((a, r) => a + fu[r].length, 0), nFull = FULL_RR.reduce((a, r) => a + all[r].ids.length, 0);
  if (fu.b1.length || nFu !== fuN) throw new Error(`REFUSED: follow-up set has ${nFu} follow-ups (b1 has ${fu.b1.length}), PREREG-gsq says ${fuN} (none in b1)`);
  if (nFull !== fullN) throw new Error(`REFUSED: roster has ${nFull} questions, PREREG-gsq says ${fullN}`);

  const wanted = (set, r) => (set === 'fu' ? fu[r] : all[r].ids);
  const runs = [...FU_RUNS.map((x) => ({ ...x, set: 'fu', rosters: RR })), ...FULL_RUNS.map((x) => ({ ...x, set: 'full', rosters: FULL_RR }))].map((x) => {
    const f = path.join(root, 'out', `${x.id}.json`);
    if (!fs.existsSync(f)) throw new Error(`REFUSED: ${x.id}.json missing`);
    const b = J(f), h = b.header;
    if (h.status !== 'complete' || h.model !== 'B' || h.repeat !== x.repeat) throw new Error(`REFUSED: ${x.id} status/model/repeat ${h.status}/${h.model}/${h.repeat}`);
    for (const r of x.rosters) {
      const got = b.records.filter((y) => y.roster === r).map((y) => y.id).sort().join(), want = [...wanted(x.set, r)].sort().join();
      if (got !== want) throw new Error(`REFUSED: ${x.id} ${r} ids differ from the expected set`);
    }
    if (b.records.some((y) => !x.rosters.includes(y.roster))) throw new Error(`REFUSED: ${x.id} has records of a roster outside the set`);
    return { ...x, records: b.records };
  });

  const exportDir = path.join(root, 'grade', 'export'), ansDir = path.join(root, 'grade', 'answers');
  for (const d of [exportDir, ansDir, path.dirname(keyPath)]) fs.mkdirSync(d, { recursive: true });
  const used = new Set(), newTag = tagGen ?? (() => crypto.randomBytes(3).toString('hex'));
  const fresh = () => { for (;;) { const t = newTag(); if (!used.has(t)) { used.add(t); return t; } } };
  const key = {}; let holes = 0;
  for (const run of runs) for (const roster of run.rosters) {
    const tag = fresh(), store = {}, h = [];
    for (const id of wanted(run.set, roster)) {
      const spoken = String(run.records.find((x) => x.roster === roster && x.id === id).spoken ?? '');
      if (!spoken.trim()) { h.push(id); continue; }
      const m = all[roster].meta?.[id] ?? {};
      store[id] = { id, level: m.level ?? null, topic: m.topic ?? null, q: questions[roster][id], model: tag, spoken };
    }
    const answersFile = path.join(ansDir, `interview60.answers.${tag}.json`);
    fs.writeFileSync(answersFile, JSON.stringify(store));
    judgeExport({ answersFile, exportDir, tag });
    const pf = path.join(exportDir, `interview60.judge.pairs.${tag}.json`);
    if (!fs.existsSync(pf)) throw new Error(`judge wrote no pairs file for ${tag}`);
    const n = J(pf).items.length;
    if (n !== Object.keys(store).length) throw new Error(`pairs file ${tag}: ${n} items, expected ${Object.keys(store).length}`);
    key[tag] = { set: run.set, arm: `G-${run.set}-r${run.repeat}`, model: 'B', repeat: run.repeat, roster, block: run.id, n: wanted(run.set, roster).length, holes: h };
    holes += h.length;
  }
  fs.writeFileSync(keyPath, JSON.stringify(key, null, 1));
  const order = Object.keys(key).sort(), r = rng(seed);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  fs.writeFileSync(path.join(root, 'grade', 'order.json'), JSON.stringify(order));
  return { files: Object.keys(key).length, holes, order };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = exportG({ all: J(path.join(H, 'data', 'roster.json')), questions: J(path.join(H, 'data', 'questions.json')) });
  console.log(`exported ${r.files} pairs files (${r.holes} holes not sent); order -> grade/order.json; key -> blind/KEY.json`);
}
