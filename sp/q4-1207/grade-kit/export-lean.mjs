// q4-1207 lean blind export (BRIEF-grade.md). 5 arms x 3 rosters = 15 blinded pairs files in the format q4-1206's run-graders.mjs consumes:
//   Q38-r1 = out/b1.json, Q38-r3 = out/b10.json (Qwen3.8, Ollama)   Q4-r1 = out/b2.json, Q4-r3 = out/b9.json (Qwen4-35B-A3B, llama.cpp)
//   GEM    = lv-1205 data/arms.json GEM (the app's Gemini 3.5-lite HIGH, the text lv-1205 graded; one run)
// Random 6-hex tags are the only arm names a grader can read; tag -> arm goes to blind/KEY.json (a sibling of grade/, outside the grader's folder).
// An empty/missing `spoken` is a hole: not sent, listed in KEY, counted as not acceptable by the tally. Refuses loudly on any id mismatch.
// Prints counts and file names only. usage: node export-lean.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SP = 'C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp';
const H1206 = `${SP}/q4-1206/harness`;
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const JUDGE = `${MAIN}/electron/test/golden/interview60.judge.mjs`;
const { rng } = await import(pathToFileURL(`${H1206}/lib/stats.mjs`).href);
const { ROSTERS } = await import(pathToFileURL(`${H1206}/lib/gates.mjs`).href);

export const CUTOFF_MS = Date.parse('2026-12-06T08:39:32Z');   // blocks started before this belong to an earlier run
export const LEAN = { 'Q38-r1': { block: 'b1', model: 'Q', repeat: 1 }, 'Q38-r3': { block: 'b10', model: 'Q', repeat: 3 }, 'Q4-r1': { block: 'b2', model: 'B', repeat: 1 }, 'Q4-r3': { block: 'b9', model: 'B', repeat: 3 } };
export const ARMS = [...Object.keys(LEAN), 'GEM'];
const LV_ROSTER = { live40: 'b1', holdout40: 'h40d', scenario50: 's50m' };
const sameSet = (a, b) => ({ missing: [...b].filter((x) => !a.has(x)), extra: [...a].filter((x) => !b.has(x)) });

function shuffled(arr, seed) { const a = arr.slice(), r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function checkInputs({ blocks, rosters, questions, gem, lvItems }) {
  if (JSON.stringify(Object.keys(rosters)) !== JSON.stringify(ROSTERS)) throw new Error(`roster keys ${Object.keys(rosters)} != ${ROSTERS}`);
  const allIds = ROSTERS.flatMap((r) => rosters[r].ids);
  if (new Set(allIds).size !== allIds.length) throw new Error('roster ids are not unique across rosters');
  // lv-1205 scored items = q4-1206 roster, per roster, with the same question text
  for (const [lvr, r] of Object.entries(LV_ROSTER)) {
    const lv = lvItems.filter((i) => i.roster === lvr && i.scored);
    const d = sameSet(new Set(lv.map((i) => i.id)), new Set(rosters[r].ids));
    if (d.missing.length || d.extra.length) throw new Error(`lv-1205 scored ids differ from roster ${r}: missing ${d.missing} extra ${d.extra}`);
    const qd = lv.filter((i) => i.q !== questions[r][i.id]).map((i) => i.id);
    if (qd.length) throw new Error(`lv-1205 question text differs from questions.json for ${r}: ${qd}`);
  }
  const g = sameSet(new Set(Object.keys(gem)), new Set(allIds));
  if (g.missing.length || g.extra.length) throw new Error(`GEM arm id set differs from the rosters: missing ${g.missing} extra ${g.extra}`);
  const bad = allIds.filter((id) => typeof gem[id]?.spoken !== 'string' && typeof gem[id]?.hole !== 'string');   // an entry is {spoken} or {hole: reason}
  if (bad.length) throw new Error(`GEM arm: neither a spoken field nor a hole reason for ${bad}`);
  const byId = Object.fromEntries(blocks.map((b) => [b.header.id, b]));
  const out = {};
  for (const [arm, s] of Object.entries(LEAN)) {
    const b = byId[s.block], id = s.block;
    if (!b) throw new Error(`block ${id} not found (arm ${arm})`);
    const h = b.header;
    if (h.kind !== 'NAT-quality') throw new Error(`block ${id}: kind ${h.kind}, expected NAT-quality`);
    if (h.model !== s.model || h.repeat !== s.repeat) throw new Error(`block ${id}: model/repeat ${h.model}/${h.repeat}, expected ${s.model}/${s.repeat}`);
    if (h.status !== 'complete') throw new Error(`block ${id}: status ${h.status}, expected complete`);
    if (!(h.startedAtMs >= CUTOFF_MS)) throw new Error(`block ${id}: started before the cutoff (too old, an earlier run)`);
    const seen = new Set();
    for (const rec of b.records) {
      const k = `${rec.roster}:${rec.id}`;
      if (!rosters[rec.roster] || !rosters[rec.roster].ids.includes(rec.id)) throw new Error(`block ${id}: record not in roster (${k})`);
      if (seen.has(k)) throw new Error(`block ${id}: duplicate record ${k}`);
      seen.add(k);
    }
    for (const r of ROSTERS) for (const rid of rosters[r].ids) if (!seen.has(`${r}:${rid}`)) throw new Error(`block ${id}: record missing for ${r}:${rid}`);
    out[arm] = b;
  }
  return out;
}

// the {id: {id, level, topic, q, model, spoken}} store the judge's --answers export reads; holes are left out (as export-blind.mjs did)
function storeOf(roster, rosters, questions, tag, spokenOf) {
  const store = {}, holes = [];
  for (const id of rosters[roster].ids) {
    const spoken = spokenOf(id);
    if (!spoken || !spoken.trim()) { holes.push(id); continue; }
    const m = rosters[roster].meta?.[id] ?? {};
    store[id] = { id, level: m.level ?? null, topic: m.topic ?? null, q: questions[roster][id], model: tag, spoken };
  }
  return { store, holes };
}

export function realJudgeExport({ answersFile, exportDir, tag }) {
  const r = spawnSync(process.execPath, [JUDGE, exportDir, '--answers', answersFile, '--export'], { encoding: 'utf8', cwd: MAIN });
  if (r.status !== 0) throw new Error(`judge export failed for ${tag} (exit ${r.status})`);
}

export function exportLean({ blocks, rosters, questions, gem, lvItems, outDir, judgeExport = realJudgeExport, seed = 1207 }) {
  const keyPath = path.join(outDir, 'blind', 'KEY.json');
  if (fs.existsSync(keyPath)) throw new Error(`REFUSED: ${keyPath} exists (blind tags are never regenerated)`);
  const armBlocks = checkInputs({ blocks, rosters, questions, gem, lvItems });
  const used = new Set(), newTag = () => { for (;;) { const t = crypto.randomBytes(3).toString('hex'); if (!used.has(t)) { used.add(t); return t; } } };
  const exportDir = path.join(outDir, 'grade', 'export'), ansDir = path.join(outDir, 'grade', 'answers');
  fs.mkdirSync(exportDir, { recursive: true }); fs.mkdirSync(ansDir, { recursive: true }); fs.mkdirSync(path.dirname(keyPath), { recursive: true });
  const key = {}; let holes = 0;
  for (const arm of ARMS) for (const roster of ROSTERS) {
    const tag = newTag();
    const spokenOf = arm === 'GEM' ? (id) => gem[id].spoken ?? '' : (() => { const m = new Map(armBlocks[arm].records.filter((r) => r.roster === roster).map((r) => [r.id, r.spoken])); return (id) => m.get(id); })();
    const { store, holes: h } = storeOf(roster, rosters, questions, tag, spokenOf);
    const answersFile = path.join(ansDir, `interview60.answers.${tag}.json`);
    fs.writeFileSync(answersFile, JSON.stringify(store));
    judgeExport({ answersFile, exportDir, tag });
    const pf = path.join(exportDir, `interview60.judge.pairs.${tag}.json`);
    if (!fs.existsSync(pf)) throw new Error(`judge wrote no pairs file for ${tag}`);
    const n = JSON.parse(fs.readFileSync(pf, 'utf8')).items.length;
    if (n !== Object.keys(store).length) throw new Error(`pairs file ${tag}: ${n} items, expected ${Object.keys(store).length}`);
    key[tag] = { arm, model: arm === 'GEM' ? 'GEM' : LEAN[arm].model, repeat: arm === 'GEM' ? null : LEAN[arm].repeat, roster, block: arm === 'GEM' ? 'lv-1205' : LEAN[arm].block, kind: 'quality', n: rosters[roster].ids.length, holes: h };
    holes += h.length;
  }
  fs.writeFileSync(keyPath, JSON.stringify(key, null, 1));
  const order = shuffled(Object.keys(key).sort(), seed);
  fs.writeFileSync(path.join(outDir, 'grade', 'order.json'), JSON.stringify(order));
  return { order, files: Object.keys(key).length, holes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const blocks = fs.readdirSync(`${H1206}/out`).filter((f) => /^b\d+\.json$/.test(f)).map((f) => J(`${H1206}/out/${f}`));
  const r = exportLean({
    blocks, rosters: J(`${H1206}/data/roster.json`), questions: J(`${H1206}/data/questions.json`),
    gem: J(`${SP}/lv-1205/data/arms.json`).GEM, lvItems: J(`${SP}/lv-1205/items.json`).items, outDir: HERE,
  });
  console.log(`exported ${r.files} pairs files (${r.holes} hole answers not sent); order -> grade/order.json; key -> blind/KEY.json`);
}
