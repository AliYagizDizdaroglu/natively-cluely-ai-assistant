// lv-1205 full MOCK dry run, end to end, no network and no model: prep (real items / clips) -> arms (real Qwen / GEM) -> mock Live rep 1 + rep 2 (virtual clock)
// -> blind export into lv-1205/dry/ -> SYNTHETIC verdicts (seeded; not a grader) -> tally. Prints counts only. Never touches the real key folder, runs/lv-r*.json or grade/.
//   node dry-run.mjs [--live-p 0.7] [--other-p 0.7] [--bad-packet]     (--bad-packet: one packet's verdicts are malformed twice -> its items leave every arm)
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { HERE } from './lib/paths.mjs';
import { mulberry32 } from './lib/blind-core.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const LIVE_P = Number(arg('--live-p', 0.7)), OTHER_P = Number(arg('--other-p', 0.7)), BAD = process.argv.includes('--bad-packet');
const step = (title, args, tailLines = 12) => {
  console.log(`\n=== ${title}`);
  const r = spawnSync(process.execPath, args, { cwd: HERE, encoding: 'utf8', maxBuffer: 64 << 20 });
  const lines = `${r.stdout}${r.stderr}`.split('\n').filter((l) => l && !/^\+\d/.test(l));
  console.log(lines.slice(-tailLines).join('\n'));
  if (r.status !== 0) { console.log(`STEP FAILED (exit ${r.status})`); process.exit(1); }
};
fs.rmSync(`${HERE}/dry`, { recursive: true, force: true });
for (const f of ['lv-mock-r1', 'lv-mock-r2']) for (const e of ['.json', '.extract.json']) fs.rmSync(`${HERE}/runs/${f}${e}`, { force: true });
fs.rmSync(`${HERE}/runs/status.mock.json`, { force: true });

step('1. prep: items + clips (real)', ['prep.mjs'], 10);
step('2. arms: Qwen r1 / r3 and GEM captured-high (real)', ['arms.mjs'], 5);
step('3a. MOCK Live rep 1 (1011 retry on L03, H05 fails twice, every 61st answer an apology, every 53rd silent)', ['run.mjs', '--mock', '--rep', '1', '--mock-fail', 'L03', '--mock-fail-twice', 'H05', '--mock-apology-every', '61', '--mock-silent-every', '53'], 4);
step('3b. MOCK Live rep 2 (1011 retry on S04, every 59th answer an apology, every 57th silent)', ['run.mjs', '--mock', '--rep', '2', '--mock-fail', 'S04', '--mock-apology-every', '59', '--mock-silent-every', '57'], 4);
step('4. blind export (dry folder, dry key)', ['export-blind.mjs', '--dry'], 20);

// 5. synthetic verdicts, seeded, per answer key; LIVE gets LIVE_P, the others OTHER_P acceptable
const key = JSON.parse(fs.readFileSync(`${HERE}/dry/key/key.json`, 'utf8'));
const rand = mulberry32(99);
const verdictFor = (arm) => {
  const p = arm.startsWith('LIVE') ? LIVE_P : OTHER_P, u = rand();
  if (u < p) return { correctness: 2, on_topic: 2, delivery: 2, reason: 'synthetic' };
  if (u < p + (1 - p) * 0.8) return { correctness: 1, on_topic: 2, delivery: 2, reason: 'synthetic' };
  return { correctness: 0, on_topic: 2, delivery: 1, reason: 'synthetic' };
};
fs.mkdirSync(`${HERE}/dry/grade/verdicts`, { recursive: true });
const tags = Object.keys(key.packets), badTag = BAD ? tags.find((t) => !key.duplicateOf[t]) : null;
for (const tag of tags) {
  const v = {};
  for (const k of key.packetKeys[tag]) v[k] = verdictFor(key.key[k]);
  if (key.duplicateOf[tag]) Object.assign(v, JSON.parse(fs.readFileSync(`${HERE}/dry/grade/verdicts/${key.duplicateOf[tag]}.json`, 'utf8')), {}); // duplicate = same scores as its original except for a few flips
  if (key.duplicateOf[tag]) { const ks = Object.keys(v).slice(0, 5); for (const k of ks) v[k] = { ...v[k], delivery: v[k].delivery === 2 ? 1 : 2 }; }
  if (tag === badTag) delete v[key.packetKeys[tag][0]];
  fs.writeFileSync(`${HERE}/dry/grade/verdicts/${tag}.json`, JSON.stringify(v));
}
if (BAD) fs.writeFileSync(`${HERE}/dry/grade/failed.json`, JSON.stringify([{ tag: badTag, reason: 'bad verdicts twice (dry)' }]));
console.log(`\n=== 5. synthetic verdicts for ${tags.length} files (LIVE p=${LIVE_P}, others p=${OTHER_P}${BAD ? `, packet ${badTag} malformed twice` : ''})`);
step('6. tally', ['tally.mjs', '--dry'], 40);
