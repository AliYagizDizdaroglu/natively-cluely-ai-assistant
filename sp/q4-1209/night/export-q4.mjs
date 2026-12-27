// q4-1209 night S4: ONE blind grading batch (PREREG S4). Every graded answer of every arm, mixed and shuffled into grader files; no arm / run / model
// name is in anything a grader can read (grade/export, grade/answers). KEY (tag -> items -> arm, run, repeat, roster) is written to blind/, outside grade/.
//   KEY.json = tag -> { id -> {arm, run (the run id, e.g. g2-fu1), repeat, roster} } (PREREG rev1 S4); holes, excluded runs and counts go to blind/META.json.
//   N answers -> F = max(ceil(N / 40), max copies of one id) files. Items are shuffled with seed 12091, then each goes to the smallest file that does not
//   yet hold its id (ties: lowest index), so no file holds two answers to one question. Grading order = seeded shuffle (seed 12092) of the tags.
// Holes (spoken empty after trim) are not sent; they are listed in KEY.holes. Runs that are not 'complete' are excluded and listed in KEY.excludedRuns.
// Refuses: an existing KEY, zero answers, a complete run whose id set differs from its roster set, a pairs file with the wrong item count.
// Prints counts only. usage: node run-q4.mjs --export
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { S4, RUN_SPEC } from './config.mjs';
import { rng } from './harness.mjs';
import { isHole } from './common.mjs';

export const fileCount = (n, maxCopies) => Math.max(Math.ceil(n / S4.perFile), maxCopies);
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const shuffle = (arr, seed) => { const a = arr.slice(), r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

export function exportQ4({ root, all, questions, runs, judgeExport, seed = S4.shuffleSeed, orderSeed = S4.orderSeed, newTag: tagGen }) {
  const keyPath = path.join(root, 'blind', 'KEY.json');
  if (fs.existsSync(keyPath)) throw new Error(`REFUSED: ${keyPath} exists (blind tags are never regenerated)`);
  const items = [], holes = [], excludedRuns = [];
  for (const id of Object.keys(runs).sort()) {
    const { header: h, records } = runs[id];
    if (h.status !== 'complete') { excludedRuns.push(id); continue; }
    const set = RUN_SPEC[h.run].set;
    const want = Object.entries(all).flatMap(([r, v]) => v.ids.filter((x) => set === 'full' || /F$/.test(x)).map((x) => `${r}:${x}`)).sort().join();
    if (records.map((x) => `${x.roster}:${x.id}`).sort().join() !== want) throw new Error(`REFUSED: ${id} ids differ from the expected ${set} set`);
    for (const x of records) {
      const meta = { arm: h.arm, run: h.run, repeat: h.repeat, set, roster: x.roster, id: x.id };
      if (isHole(x)) holes.push(meta); else items.push({ ...meta, spoken: String(x.spoken) });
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
    tags[tag] = Object.fromEntries(f.items.map((it) => [it.id, { arm: it.arm, run: `${it.arm}-${it.run}`, repeat: it.repeat, roster: it.roster }]));
  }
  fs.writeFileSync(keyPath, JSON.stringify(tags, null, 1));
  fs.writeFileSync(path.join(path.dirname(keyPath), 'META.json'), JSON.stringify({ holes: holes.map((h) => ({ ...h, run: `${h.arm}-${h.run}` })), excludedRuns, N: items.length, F, perFile: S4.perFile, seed, orderSeed }, null, 1));
  const order = shuffle(Object.keys(tags).sort(), orderSeed);
  fs.writeFileSync(path.join(root, 'grade', 'order.json'), JSON.stringify(order));
  return { files: F, answers: items.length, holes: holes.length, excludedRuns, order };
}
