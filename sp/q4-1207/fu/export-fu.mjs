// q4-1207 fu blind export (PREREG.md): 8 runs x 2 rosters (h40d, s50m; b1 has no follow-ups) = 16 blinded pairs files, through the
// same judge --answers --export path as grade-kit/export-lean.mjs (realJudgeExport is imported from there). Random 6-hex tags are the
// only names a grader sees; tag -> run goes to blind/KEY.json (outside grade/). Refuses on: a run that is not complete, wrong model or
// repeat for its slot, an existing KEY, an id set that differs from the 31 follow-ups. Prints counts only.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const H = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/q4-1206/harness';
const { realJudgeExport } = await import(pathToFileURL(path.join(HERE, '..', 'grade-kit', 'export-lean.mjs')).href);
const { rng } = await import(pathToFileURL(path.join(H, 'lib', 'stats.mjs')).href);
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const ORDER = [['B', 1], ['Q', 1], ['Q', 2], ['B', 2], ['B', 3], ['Q', 3], ['Q', 4], ['B', 4]];   // = run-fu.mjs ORDER
const RR = ['h40d', 's50m'];

const all = J(path.join(H, 'data', 'roster.json')), questions = J(path.join(H, 'data', 'questions.json'));
const fu = Object.fromEntries(RR.map((r) => [r, all[r].ids.filter((id) => /F$/.test(id))]));
if (all.b1.ids.some((id) => /F$/.test(id)) || RR.reduce((a, r) => a + fu[r].length, 0) !== 31) throw new Error('REFUSED: follow-up set is not the 31 of PREREG');
const keyPath = path.join(HERE, 'blind', 'KEY.json');
if (fs.existsSync(keyPath)) throw new Error(`REFUSED: ${keyPath} exists (blind tags are never regenerated)`);

const runs = ORDER.map(([model, repeat], i) => {
  const id = `fu${i + 1}`, b = J(path.join(HERE, 'out', `${id}.json`)), h = b.header;
  if (h.status !== 'complete' || h.model !== model || h.repeat !== repeat) throw new Error(`REFUSED: ${id} status/model/repeat ${h.status}/${h.model}/${h.repeat}`);
  for (const r of RR) {
    const got = b.records.filter((x) => x.roster === r).map((x) => x.id).sort().join(), want = [...fu[r]].sort().join();
    if (got !== want) throw new Error(`REFUSED: ${id} ${r} ids differ from the follow-up set`);
  }
  return { id, model, repeat, records: b.records };
});

const exportDir = path.join(HERE, 'grade', 'export'), ansDir = path.join(HERE, 'grade', 'answers');
for (const d of [exportDir, ansDir, path.dirname(keyPath)]) fs.mkdirSync(d, { recursive: true });
const used = new Set(), newTag = () => { for (;;) { const t = crypto.randomBytes(3).toString('hex'); if (!used.has(t)) { used.add(t); return t; } } };
const key = {}; let holes = 0;
for (const run of runs) for (const roster of RR) {
  const tag = newTag(), store = {}, h = [];
  for (const id of fu[roster]) {
    const spoken = String(run.records.find((x) => x.roster === roster && x.id === id).spoken ?? '');
    if (!spoken.trim()) { h.push(id); continue; }
    const m = all[roster].meta?.[id] ?? {};
    store[id] = { id, level: m.level ?? null, topic: m.topic ?? null, q: questions[roster][id], model: tag, spoken };
  }
  const answersFile = path.join(ansDir, `interview60.answers.${tag}.json`);
  fs.writeFileSync(answersFile, JSON.stringify(store));
  realJudgeExport({ answersFile, exportDir, tag });
  const pf = path.join(exportDir, `interview60.judge.pairs.${tag}.json`);
  const n = JSON.parse(fs.readFileSync(pf, 'utf8')).items.length;
  if (n !== Object.keys(store).length) throw new Error(`pairs file ${tag}: ${n} items, expected ${Object.keys(store).length}`);
  key[tag] = { arm: `${run.model === 'B' ? 'Q4' : 'Q38'}-r${run.repeat}`, model: run.model, repeat: run.repeat, roster, block: run.id, n: fu[roster].length, holes: h };
  holes += h.length;
}
fs.writeFileSync(keyPath, JSON.stringify(key, null, 1));
const order = Object.keys(key).sort(), r = rng(12071);
for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
fs.writeFileSync(path.join(HERE, 'grade', 'order.json'), JSON.stringify(order));
console.log(`exported ${Object.keys(key).length} pairs files (${holes} holes not sent); order -> grade/order.json; key -> blind/KEY.json`);
