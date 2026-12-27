// lv-1205 step 4: blind export (PREREG.frozen.md section 4). Combines LIVE r1 / r2 (runs/<name>.extract.json), QWEN r1 / r3 and GEM (data/arms.json) into 13 blind
// packets + 1 duplicate (seed 20261205). Packets go to grade/export/interview60.judge.pairs.<tag>.json, the grading order to grade/order.json, and the KEY
// (key -> arm, holes, tags) to sp/lv-1205-key/key.json, a folder no grader cwd or allowed path points at. REFUSES if the key exists (a batch that may have
// been graded is never rebuilt). Prints counts and tags only.
//   node export-blind.mjs                      real: runs/lv-r1 + runs/lv-r2
//   node export-blind.mjs --dry                dry run: runs/lv-mock-r1 + lv-mock-r2 into lv-1205/dry/{grade,key}
import fs from 'node:fs';
import { HERE, KEYDIR, SEED, RUBRIC_FROM } from './lib/paths.mjs';
import { exportBlind, ARM_ORDER } from './lib/blind-core.mjs';

const DRY = process.argv.includes('--dry');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = DRY ? `${HERE}/dry` : HERE, KEY = DRY ? `${HERE}/dry/key` : KEYDIR;
const L1 = arg('--live1', DRY ? 'lv-mock-r1' : 'lv-r1'), L2 = arg('--live2', DRY ? 'lv-mock-r2' : 'lv-r2');
const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

if (fs.existsSync(`${KEY}/key.json`)) { console.log(`REFUSED: ${KEY}/key.json exists (never rebuild a batch that may be graded)`); process.exit(3); }
const { items, chains } = J(`${HERE}/items.json`);
const arms = J(`${HERE}/data/arms.json`);
const answers = { 'QWEN-r1': arms['QWEN-r1'], 'QWEN-r3': arms['QWEN-r3'], GEM: arms.GEM };
for (const [arm, name] of [['LIVE-r1', L1], ['LIVE-r2', L2]]) {
  const f = `${HERE}/runs/${name}.extract.json`;
  if (!fs.existsSync(f)) { console.log(`REFUSED: ${f} missing (run and extract ${arm} first)`); process.exit(2); }
  const ex = J(f);
  answers[arm] = {};
  for (const i of items.filter((x) => x.scored && !x.noAudio)) {
    const r = ex.items[i.id];
    if (!r) throw new Error(`${arm}: ${i.id} absent from ${name}.extract.json (a partial run cannot be exported)`);
    answers[arm][i.id] = r.status === 'answered' ? { spoken: r.answer } : { hole: r.status };
  }
}
const rubric = J(RUBRIC_FROM).rubric;
const r = exportBlind({ items, chains, answers, seed: SEED, rubric });
fs.mkdirSync(`${ROOT}/grade/export`, { recursive: true }); fs.mkdirSync(KEY, { recursive: true });
for (const [tag, p] of Object.entries(r.packets)) fs.writeFileSync(`${ROOT}/grade/export/interview60.judge.pairs.${tag}.json`, JSON.stringify(p, null, 1));
fs.writeFileSync(`${ROOT}/grade/order.json`, JSON.stringify(r.order));
fs.writeFileSync(`${KEY}/key.json`, JSON.stringify({ ...r.key, live: { 'LIVE-r1': L1, 'LIVE-r2': L2 }, dry: DRY }, null, 1));
for (const tag of r.order) console.log(`packet ${tag}${r.key.duplicateOf[tag] ? ` (duplicate of ${r.key.duplicateOf[tag]})` : ''}: ${r.packets[tag].items.length} answers, ${r.key.packets[tag].length} items`);
const total = Object.entries(r.packets).filter(([t]) => !r.key.duplicateOf[t]).reduce((a, [, p]) => a + p.items.length, 0);
console.log(`answers sent ${total} of ${items.filter((x) => x.scored && !x.noAudio).length * ARM_ORDER.length}; holes (not sent) ${r.key.holes.length}: ${ARM_ORDER.map((a) => `${a} ${r.key.holes.filter((h) => h.arm === a).length}`).join(', ')}`);
console.log(`key -> ${KEY}/key.json; packets -> ${ROOT}/grade/export; order -> ${ROOT}/grade/order.json`);
