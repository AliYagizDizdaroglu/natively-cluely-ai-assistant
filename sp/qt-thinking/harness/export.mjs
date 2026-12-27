// Blind export (PREREG section 9, C10). One batch = one root: <root>/grade/{answers,export,verdicts,order.json}, KEY in <root>/blind/ (outside grade/).
// Ids and counts only on stdout. No arm, round or model name in anything a grader can read (grade/). Holes are not sent; they are listed in blind/META.json.
// Pure of the grader: `judgeExport({answersFile, exportDir, tag})` is injected (q4-1207 grade-kit export-lean realJudgeExport in real use).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { S4, SEEDS, CLASSES, SPEED } from './config.mjs';
import { shuffle } from './lib/schedule.mjs';
import { speedBars, idsFor } from './lib/tally-core.mjs';

export const fileCount = (n, maxCopies, minFiles) => Math.max(Math.ceil(n / S4.perFile), maxCopies, minFiles);   // 352 answers -> max(9, 8) = 9
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

/** Deals items into files, one copy of an id per file (smallest file without that id). Returns files of items. */
export function deal(items, { seed, minFiles }) {
  const copies = new Map(); for (const it of items) copies.set(it.id, (copies.get(it.id) ?? 0) + 1);
  const F = fileCount(items.length, Math.max(...copies.values()), minFiles), files = Array.from({ length: F }, () => ({ items: [], ids: new Set() }));
  for (const it of shuffle(items, seed)) {
    let best = -1; for (let i = 0; i < F; i++) if (!files[i].ids.has(it.id) && (best < 0 || files[i].items.length < files[best].items.length)) best = i;
    if (best < 0) throw new Error(`REFUSED: no file can take id ${it.id}`);
    files[best].items.push(it); files[best].ids.add(it.id);
  }
  return files;
}

/** kind 'answers': items {arm,id,round,spoken}; kind 'cues': items {arm,id,round,cues:string[]}. */
export function exportBatch({ root, kind = 'answers', items, holes = [], questions, seed, orderSeed, minFiles = 1, judgeExport = null, newTag }) {
  const keyPath = path.join(root, 'blind', 'KEY.json');
  if (fs.existsSync(keyPath)) throw new Error(`REFUSED: ${keyPath} exists (blind tags are never regenerated)`);
  if (!items.length) throw new Error('REFUSED: no answers to export');
  const files = deal(items, { seed, minFiles }), g = path.join(root, 'grade'), exportDir = path.join(g, 'export'), ansDir = path.join(g, 'answers');
  for (const d of [exportDir, ansDir, path.dirname(keyPath)]) fs.mkdirSync(d, { recursive: true });
  const used = new Set(), gen = newTag ?? (() => crypto.randomBytes(3).toString('hex')), fresh = () => { for (;;) { const t = gen(); if (!used.has(t)) { used.add(t); return t; } } }, tags = {};
  for (const f of files) {
    const tag = fresh(), store = {};
    if (kind === 'cues') {   // B6: the cue kit's pairs shape { key, question, cues, answer } (key = the id: nothing in it names an arm); the KEY stays in blind/. No answer-judge export is involved.
      fs.writeFileSync(path.join(exportDir, `interview60.judge.pairs.${tag}.json`), JSON.stringify({ items: f.items.map((it) => ({ key: it.id, question: questions[it.id], cues: it.cues, answer: String(it.spoken ?? '') })) }));
      tags[tag] = Object.fromEntries(f.items.map((it) => [it.id, { arm: it.arm, id: it.id, round: it.round }])); continue;
    }
    for (const it of f.items) store[it.id] = { id: it.id, q: questions[it.id], model: tag, spoken: String(it.spoken) };
    const ansFile = path.join(ansDir, `interview60.answers.${tag}.json`); fs.writeFileSync(ansFile, JSON.stringify(store));
    if (judgeExport) {
      judgeExport({ answersFile: ansFile, exportDir, tag });
      const pf = path.join(exportDir, `interview60.judge.pairs.${tag}.json`); if (!fs.existsSync(pf)) throw new Error(`judge wrote no pairs file for ${tag}`);
      const n = J(pf).items.length; if (n !== f.items.length) throw new Error(`pairs file ${tag}: ${n} items, expected ${f.items.length}`);
    }
    tags[tag] = Object.fromEntries(f.items.map((it) => [it.id, { arm: it.arm, round: it.round }]));
  }
  fs.writeFileSync(keyPath, JSON.stringify(tags, null, 1));
  fs.writeFileSync(path.join(path.dirname(keyPath), 'META.json'), JSON.stringify({ kind, holes, N: items.length, F: files.length, perFile: S4.perFile, seed, orderSeed }, null, 1));
  const order = shuffle(Object.keys(tags).sort(), orderSeed); fs.writeFileSync(path.join(g, 'order.json'), JSON.stringify(order));
  return { files: files.length, answers: items.length, holes: holes.length, order };
}

/** KEY -> { arm: { id: { tag, round } } }; refuses an id that appears twice for one arm. */
export function readKey(root) {
  const key = J(path.join(root, 'blind', 'KEY.json')), out = {};
  for (const [tag, m] of Object.entries(key)) for (const [id, v] of Object.entries(m)) { const a = (out[v.arm] ??= {}); if (a[id]) throw new Error(`REFUSED: KEY holds ${v.arm} ${id} twice`); a[id] = { tag, round: v.round }; }
  return out;
}

/** Best cap: the CAP arm with the largest N that passes S-H1..S-H3 on RH; none passes -> CAP-64. Timing alone (no verdict is read). */
export function bestCap(data, capArms) {
  const N = (a) => Number(/^CAP-(\d+)$/.exec(a)?.[1] ?? NaN), caps = capArms.filter((a) => Number.isFinite(N(a))).sort((a, b) => N(b) - N(a));
  for (const a of caps) { const { ids } = idsFor(data, a), s = speedBars(data, a, 'RH', ids.RH, false); if (s.H1 && s.H2 && s.H3) return { arm: a, passes: true }; }
  return { arm: caps.at(-1) ?? null, passes: false };   // none passes: the smallest KEPT cap (CAP-64 when kept), or null when every CAP arm was dropped
}

/** Items of the final records of the arms in `arms`: answers (non-hole) and holes. `recs` = { arm: { id: record } }. */
export function itemsOf(recs, arms, { cue = null } = {}) {
  const items = [], holes = [];
  for (const arm of arms) for (const [id, r] of Object.entries(recs[arm] ?? {})) {
    if (cue && !cue.includes(id)) continue;
    if (cue) { if (r.hole || !r.cuePresent) holes.push({ arm, id, kind: r.hole ?? 'no-cue' }); else items.push({ arm, id, round: r.round ?? null, cues: r.cues, spoken: r.spoken }); }
    else if (r.hole || !String(r.spoken ?? '').trim()) holes.push({ arm, id, kind: r.hole ?? 'empty' }); else items.push({ arm, id, round: r.round ?? null, spoken: r.spoken });
  }
  return { items, holes };
}
export const SEED = { g1: SEEDS.g1Shuffle, g1Order: SEEDS.g1Order, g2: SEEDS.g2, cueG1: SEEDS.cueG1Shuffle, cueG1Order: SEEDS.cueG1Order, cueG2: SEEDS.cueG2 };
void CLASSES; void SPEED;
