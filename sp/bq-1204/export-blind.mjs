// bq-1204 PREREG 4: blind export. One pairs file per (model, repeat, roster) of the completed, non-voided quality blocks
// (latest completed block per model/repeat = a re-run replaces its voided original), tagged with a random 6-hex used as the arm
// name everywhere a grader can read; the mapping goes to blind/KEY.json (outside grade/). Plus two calibration copies (the b1
// file of r1 of each model, fresh tags) for G1. Grading order = seeded shuffle (seed 1204). Numbers and file names only.
// usage: node export-blind.mjs        (reads out/*.json, data/roster.json, data/questions.json; writes blind/ and grade/)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { rng } from './lib/stats.mjs';
import { ROSTERS } from './lib/gates.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const JUDGE = `${MAIN}/electron/test/golden/interview60.judge.mjs`;

export function seededShuffle(arr, seed) { const a = arr.slice(), r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
export function assertSameKeySets(byTag) {
  let ref = null;
  for (const [tag, items] of Object.entries(byTag)) for (const it of items) { const k = Object.keys(it).sort().join(','); if (ref === null) ref = k; else if (k !== ref) throw new Error(`pairs ${tag}: item key set differs (${k} vs ${ref})`); }
}

export function exportBlind({ blocks, rosters, questions, outDir, judge = JUDGE, seed = 1204 }) {
  const keyPath = path.join(outDir, 'blind', 'KEY.json');
  if (fs.existsSync(keyPath)) throw new Error(`REFUSED: ${keyPath} exists (blind tags are never regenerated)`);
  const q = blocks.filter((b) => ['NAT-quality', 'ER-quality'].includes(b.header.kind) && b.header.status === 'complete');
  const latest = new Map();
  for (const b of q) { const k = `${b.header.model}${b.header.repeat}`; if (!latest.has(k) || latest.get(k).header.startedAtMs < b.header.startedAtMs) latest.set(k, b); }
  const used = new Set(), newTag = () => { for (;;) { const t = crypto.randomBytes(3).toString('hex'); if (!used.has(t)) { used.add(t); return t; } } };
  const items = [];                                                    // {tag, model, repeat, mode, roster, block, kind, of?}
  for (const b of latest.values()) for (const r of ROSTERS) items.push({ tag: newTag(), model: b.header.model, repeat: b.header.repeat, mode: b.header.mode, roster: r, block: b.header.id, kind: 'quality' });
  for (const model of ['B', 'Q']) { const o = items.find((x) => x.model === model && x.repeat === 1 && x.roster === 'b1'); if (o) items.push({ ...o, tag: newTag(), kind: 'calib', of: o.tag }); }
  const exportDir = path.join(outDir, 'grade', 'export'), ansDir = path.join(outDir, 'grade', 'answers');
  fs.mkdirSync(exportDir, { recursive: true }); fs.mkdirSync(ansDir, { recursive: true }); fs.mkdirSync(path.dirname(keyPath), { recursive: true });
  const byId = new Map(blocks.map((b) => [b.header.id, b])), pairsByTag = {};
  for (const it of items) {
    const blk = byId.get(it.block), store = {};
    for (const rec of blk.records.filter((x) => x.roster === it.roster)) {
      if (!rec.spoken || !rec.spoken.trim()) continue;                   // empty/missing: not delivered, scored wrong by the tally
      const m = rosters[it.roster].meta?.[rec.id] ?? {};
      store[rec.id] = { id: rec.id, level: m.level ?? null, topic: m.topic ?? null, q: questions[it.roster][rec.id], model: it.tag, spoken: rec.spoken };
    }
    const f = path.join(ansDir, `interview60.answers.${it.tag}.json`); fs.writeFileSync(f, JSON.stringify(store));
    const r = spawnSync(process.execPath, [judge, exportDir, '--answers', f, '--export'], { encoding: 'utf8', cwd: MAIN });
    if (r.status !== 0) throw new Error(`judge export failed for ${it.tag} (exit ${r.status})`);
    pairsByTag[it.tag] = JSON.parse(fs.readFileSync(path.join(exportDir, `interview60.judge.pairs.${it.tag}.json`), 'utf8')).items;
  }
  assertSameKeySets(pairsByTag);
  fs.writeFileSync(keyPath, JSON.stringify(Object.fromEntries(items.map(({ tag, ...e }) => [tag, e])), null, 1));
  const order = seededShuffle(items.map((x) => x.tag).sort(), seed);
  fs.writeFileSync(path.join(outDir, 'grade', 'order.json'), JSON.stringify(order));
  return { order, files: items.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { loadBlocks } = await import('./lib/tally-io.mjs');
  const r = exportBlind({ blocks: loadBlocks(path.join(HERE, 'out')), rosters: JSON.parse(fs.readFileSync(path.join(HERE, 'data', 'roster.json'), 'utf8')), questions: JSON.parse(fs.readFileSync(path.join(HERE, 'data', 'questions.json'), 'utf8')), outDir: HERE });
  console.log(`exported ${r.files} pairs files (incl. calibration); order written to grade/order.json`);
}
