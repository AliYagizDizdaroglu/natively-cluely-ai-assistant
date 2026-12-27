// q4-1210 night step 3 S4: ONE blind export (PREREG 3.3), adapted from q4-1209 export-q4.mjs. Every graded answer of every COMPLETE run (gem-r1, q2g-r1, q2g-r3 = 378
// answers at most) mixed and shuffled into 10 grader files of <= 40 (a file never holds two answers to one question); no arm / run / model name is in anything a grader
// can read (grade/export, grade/answers). KEY (tag -> id -> {arm, run, repeat, roster}) goes to blind/, outside grade/. Shuffle seed 12101, grading order seed 12102.
// Holes (spoken empty after trim) are not sent; they are listed in blind/META.json with their kind. Runs that are not 'complete' are excluded and listed there.
// Refuses: an existing KEY, zero answers, a complete run whose id set differs from the roster set, a pairs file with the wrong item count.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { S4 } from './config.mjs';
import { isHole } from './common.mjs';
import { shuffle } from './soak.mjs';

export const fileCount = (n, maxCopies) => Math.max(Math.ceil(n / S4.perFile), maxCopies);
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

export function exportStep3({ root, all, questions, runs, judgeExport, seed = S4.shuffleSeed, orderSeed = S4.orderSeed, newTag: tagGen }) {
  const keyPath = path.join(root, 'blind', 'KEY.json');
  if (fs.existsSync(keyPath)) throw new Error(`REFUSED: ${keyPath} exists (blind tags are never regenerated)`);
  const items = [], holes = [], excludedRuns = [];
  const want = Object.entries(all).flatMap(([r, v]) => v.ids.map((x) => `${r}:${x}`)).sort().join();
  for (const id of Object.keys(runs).sort()) {
    const { header: h, records } = runs[id];
    if (h.status !== 'complete') { excludedRuns.push(id); continue; }
    if (records.map((x) => `${x.roster}:${x.id}`).sort().join() !== want) throw new Error(`REFUSED: ${id} ids differ from the roster set`);
    for (const x of records) {
      const meta = { arm: h.arm, run: id, repeat: h.repeat, roster: x.roster, id: x.id };
      if (isHole(x)) holes.push({ ...meta, kind: x.hole ?? 'empty' }); else items.push({ ...meta, spoken: String(x.spoken) });
    }
  }
  if (!items.length) throw new Error('REFUSED: no answers to export');
  const copies = new Map(); for (const it of items) copies.set(it.id, (copies.get(it.id) ?? 0) + 1);
  const F = fileCount(items.length, Math.max(...copies.values()));
  const files = Array.from({ length: F }, () => ({ items: [], ids: new Set() }));
  for (const it of shuffle(items, seed)) {
    let best = -1; for (let i = 0; i < F; i++) if (!files[i].ids.has(it.id) && (best < 0 || files[i].items.length < files[best].items.length)) best = i;
    if (best < 0) throw new Error(`REFUSED: no file can take id ${it.id}`);
    files[best].items.push(it); files[best].ids.add(it.id);
  }
  const exportDir = path.join(root, 'grade', 'export'), ansDir = path.join(root, 'grade', 'answers');
  for (const d of [exportDir, ansDir, path.dirname(keyPath)]) fs.mkdirSync(d, { recursive: true });
  const used = new Set(), newTag = tagGen ?? (() => crypto.randomBytes(3).toString('hex'));
  const fresh = () => { for (;;) { const t = newTag(); if (!used.has(t)) { used.add(t); return t; } } };
  const tags = {};
  for (const f of files) {
    const tag = fresh(), store = {};
    for (const it of f.items) { const m = all[it.roster].meta?.[it.id] ?? {}; store[it.id] = { id: it.id, level: m.level ?? null, topic: m.topic ?? null, q: questions[it.roster][it.id], model: tag, spoken: it.spoken }; }
    const answersFile = path.join(ansDir, `interview60.answers.${tag}.json`);
    fs.writeFileSync(answersFile, JSON.stringify(store));
    judgeExport({ answersFile, exportDir, tag });
    const pf = path.join(exportDir, `interview60.judge.pairs.${tag}.json`);
    if (!fs.existsSync(pf)) throw new Error(`judge wrote no pairs file for ${tag}`);
    const n = J(pf).items.length;
    if (n !== f.items.length) throw new Error(`pairs file ${tag}: ${n} items, expected ${f.items.length}`);
    tags[tag] = Object.fromEntries(f.items.map((it) => [it.id, { arm: it.arm, run: it.run, repeat: it.repeat, roster: it.roster }]));
  }
  fs.writeFileSync(keyPath, JSON.stringify(tags, null, 1));
  fs.writeFileSync(path.join(path.dirname(keyPath), 'META.json'), JSON.stringify({ holes, excludedRuns, N: items.length, F, perFile: S4.perFile, seed, orderSeed }, null, 1));
  const order = shuffle(Object.keys(tags).sort(), orderSeed);
  fs.writeFileSync(path.join(root, 'grade', 'order.json'), JSON.stringify(order));
  return { files: F, answers: items.length, holes: holes.length, excludedRuns, order };
}
