// lv-1205 step 6: the tally (PREREG.frozen.md sections 5-7), mechanical. Reads items.json, the blind key (sp/lv-1205-key/key.json), the verdict files, the Live extraction
// files and runs/status.json; applies lib/tally-core.mjs; writes tally.json and prints NUMBERS ONLY (no question or answer text, no arm-revealing detail beyond the table).
// Refuses (exit 2) when a packet is neither validly graded nor recorded as failed (grade/failed.json): run the graders first.
//   node tally.mjs            real batch
//   node tally.mjs --dry      the dry run's batch under lv-1205/dry (synthetic verdicts)
import fs from 'node:fs';
import { HERE, KEYDIR } from './lib/paths.mjs';
import { tally, classify, MARGINS } from './lib/tally-core.mjs';
import { ARM_ORDER } from './lib/blind-core.mjs';
import { readVerdictsFile } from './lib/verdicts.mjs';

const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const pct = (a, p) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.max(0, Math.min(s.length - 1, Math.ceil(p * s.length - 1e-9) - 1))]; };

export function runTally({ root = HERE, keyDir = KEYDIR, dry = false, write = true } = {}) {
  const statusFile = `${HERE}/runs/status${dry ? '.mock' : ''}.json`;
  const status = fs.existsSync(statusFile) ? J(statusFile) : {};
  const { items: all } = J(`${HERE}/items.json`);
  const items = all.filter((i) => i.scored).map((i) => ({ id: i.id, roster: i.roster, cls: i.cls }));
  if (['budget-stop', 'not-run-service', 'early-stop'].some((s) => [status.r1, status.r2].includes(s))) {
    const t = tally({ items, arms: {}, status });
    if (write) fs.writeFileSync(`${root}/tally.json`, JSON.stringify(t, null, 1));
    return t;
  }
  const key = J(`${keyDir}/key.json`);
  const failedFile = `${root}/grade/failed.json`;
  const failedTags = new Set((fs.existsSync(failedFile) ? J(failedFile) : []).map((f) => f.tag));
  const arms = Object.fromEntries(ARM_ORDER.map((a) => [a, { verdicts: {}, holes: {} }]));
  for (const h of key.holes) arms[h.arm].holes[h.id] = h.reason;
  const dupTags = new Set(Object.keys(key.duplicateOf)), gradeExcluded = new Set(), packetState = {}, perPacket = {};
  for (const tag of Object.keys(key.packets)) {
    const v = readVerdictsFile(`${root}/grade/verdicts/${tag}.json`, key.packetKeys[tag]);
    packetState[tag] = v.valid ? 'valid' : failedTags.has(tag) ? 'failed' : 'ungraded';
    perPacket[tag] = v;
    if (dupTags.has(tag)) continue;                                      // the duplicate is report-only
    if (packetState[tag] === 'ungraded') throw new Error(`packet ${tag} is neither validly graded nor recorded as failed: run the graders (and re-run for a bad output) first`);
    if (packetState[tag] === 'failed') { for (const id of key.packets[tag]) gradeExcluded.add(id); continue; }
    for (const k of key.packetKeys[tag]) { const id = k.split('#')[0]; arms[key.key[k]].verdicts[id] = v.verdicts[k]; }
  }
  // arms must not carry a hole for an item that also got a verdict (a hole is never sent) and every other item must be graded: the core checks both
  const t = tally({ items, arms, noAudio: key.noAudio, gradeExcluded: [...gradeExcluded], status: { r1: status.r1 ?? 'complete', r2: status.r2 ?? 'complete' } });
  t.packetState = packetState;
  // report only: duplicate-grader agreement
  t.duplicate = {};
  for (const [dup, orig] of Object.entries(key.duplicateOf)) {
    const a = perPacket[dup], b = perPacket[orig];
    if (a?.valid && b?.valid) {
      const ks = key.packetKeys[orig];
      const cls = ks.filter((k) => classify(a.verdicts[k]) === classify(b.verdicts[k])).length;
      const exact = ks.filter((k) => ['correctness', 'on_topic', 'delivery'].every((f) => a.verdicts[k][f] === b.verdicts[k][f])).length;
      t.duplicate[dup] = { of: orig, answers: ks.length, sameClass: cls, sameScores: exact };
    } else t.duplicate[dup] = { of: orig, note: 'not both validly graded' };
  }
  // report only: grader models, first word, reliability
  t.graderModels = {};
  for (const tag of Object.keys(key.packets)) {
    const f = `${root}/grade/grading/${tag}.result.json`;
    try { t.graderModels[tag] = Object.keys(J(f).modelUsage ?? {}); } catch { t.graderModels[tag] = null; }
  }
  const armsData = fs.existsSync(`${HERE}/data/arms.json`) ? J(`${HERE}/data/arms.json`) : {};
  const scoredIds = items.map((i) => i.id).filter((id) => !key.noAudio.includes(id));
  t.firstWordMs = {};
  for (const [a, name] of Object.entries(key.live ?? {})) {
    const ex = J(`${HERE}/runs/${name}.extract.json`);
    const v = scoredIds.map((id) => ex.items[id]).filter((r) => r?.status === 'answered' && r.ttftMs != null).map((r) => r.ttftMs);
    t.firstWordMs[a] = { n: v.length, p50: pct(v, 0.5), p90: pct(v, 0.9), clock: 'clip end -> first transcription text' };
    t[`reliability_${a}`] = ex.reliability;
  }
  for (const a of ['QWEN-r1', 'QWEN-r3', 'GEM']) {
    const v = scoredIds.map((id) => armsData[a]?.[id]).filter((r) => r && !r.hole && r.ttftMs != null).map((r) => r.ttftMs);
    t.firstWordMs[a] = { n: v.length, p50: pct(v, 0.5), p90: pct(v, 0.9), clock: a === 'GEM' ? 'request -> first token, offline replay' : 'request -> first token, local Ollama' };
  }
  if (write) fs.writeFileSync(`${root}/tally.json`, JSON.stringify(t, null, 1));
  return t;
}

const f1 = (x) => (Number.isFinite(x) ? x.toFixed(3) : 'n/a');
export function summary(t) {
  const L = [];
  L.push(`VERDICT vs GEM (headline, the app's answerer): ${t.verdict.GEM}`, `VERDICT vs QWEN (offline backup): ${t.verdict.QWEN}`, `fired check: ${t.firedCheck}${t.reasons.length ? ' | ' + t.reasons.join(' | ') : ''}`);
  if (!t.rates) return L.join('\n');
  L.push('', 'rate = acceptable / scored items in the class; a hole counts as not acceptable; counts are per-sample means (LIVE and QWEN: 2 samples, GEM: 1)');
  for (const set of ['MH', 'HARD', 'FU', 'EASY', 'ALL']) {
    L.push(`${set.padEnd(5)} n ${String(t.rates.LIVE[set].n).padStart(3)} | ` + ['LIVE', 'QWEN', 'GEM'].map((a) => { const r = t.rates[a][set]; return `${a} ${f1(r.rate)} (acc ${r.acceptable.toFixed(1)} weak ${r.weak.toFixed(1)} wrong ${r.wrong.toFixed(1)} holes ${r.holes.toFixed(1)}; answered-only ${f1(r.answeredOnlyRate)})`; }).join(' | '));
  }
  L.push('', `noise check (QWEN r1 vs r3, MH): ${f1(t.noise.diff)} vs ${t.noise.threshold} -> ${t.noise.fires ? 'FIRES' : 'ok'}`,
    `reliability (check 3): LIVE holes ${t.reliability.liveHoles} of ${t.reliability.denominator} (limit ${t.reliability.limit.toFixed(1)}) -> ${t.reliability.fires ? 'FIRES' : 'ok'}`,
    `stability (check 4): |LIVE r1 - LIVE r2| MH ${f1(t.stability.diff)} -> ${t.stability.fires ? 'FIRES' : 'ok'}`,
    `grader exclusion: ${t.graderExclusion.excludedMH} of ${t.graderExclusion.mh} MH items (${f1(t.graderExclusion.share)})${t.graderExclusion.fires ? ' -> FIRES' : ''}`);
  for (const x of ['GEM', 'QWEN']) {
    const b = t.table[x], m = MARGINS[x];
    L.push(`vs ${x}: MH ${b.passMH ? 'pass' : 'FAIL'} (>= ${f1(b.thresholds.MH)}, margin ${m.MH}), HARD ${b.passHARD ? 'pass' : 'miss'} (>= ${f1(b.thresholds.HARD)}), FU ${b.passFU ? 'pass' : 'miss'} (>= ${f1(b.thresholds.FU)}), safety ${b.safety ? 'pass' : 'FAIL'} -> table ${b.verdict}`);
  }
  L.push(`safety vs GEM: LIVE wrong ${t.safety.GEM.liveWrongMean} (mean of 2 reps) vs GEM wrong ${t.safety.GEM.gemWrong} + 2; vs QWEN: LIVE wrong ${t.safety.QWEN.liveWrong} (both reps) vs QWEN wrong ${t.safety.QWEN.qwenWrong} + 3 (if LIVE and QWEN were both averaged: ${t.safety.QWEN.passIfMeans ? 'pass' : 'fail'})`);
  L.push('', `excluded: no-audio [${t.excluded.noAudio.join(',')}], grader-failed [${t.excluded.grader.join(',')}]`);
  for (const [roster, byArm] of Object.entries(t.perRoster)) L.push(`roster ${roster} (report only): ` + ARM_ORDER.map((a) => `${a} ${byArm[a].acceptable}/${byArm[a].n}`).join(' '));
  if (t.firstWordMs) L.push('', 'first word (report only; three different clocks, never compared): ' + Object.entries(t.firstWordMs).map(([a, v]) => `${a} n ${v.n} p50 ${v.p50} p90 ${v.p90} ms`).join(' | '));
  for (const [dup, d] of Object.entries(t.duplicate ?? {})) L.push(`duplicate grader ${dup} of ${d.of}: ${d.sameClass != null ? `same verdict class ${d.sameClass}/${d.answers}, same three scores ${d.sameScores}/${d.answers}` : d.note}`);
  for (const a of Object.keys(t).filter((k) => k.startsWith('reliability_'))) { const r = t[a]; L.push(`${a.replace('reliability_', '')}: answered ${r.answered}/${r.scored}, holes ${r.holes}, 1011 ${r.closes1011}, other abnormal ${r.otherAbnormal}, silence ${r.silence}, holding ${r.holdingLines}, apologies ${r.apologies}, premature ${r.prematureItems}, retries ${r.retriesUsed}`); }
  const models = [...new Set(Object.values(t.graderModels ?? {}).flat().filter(Boolean))];
  L.push(`grader models seen in the transcripts: ${models.join(', ') || 'none recorded'}`);
  return L.join('\n');
}
if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('tally.mjs') && import.meta.url.endsWith('tally.mjs')) {
  const dry = process.argv.includes('--dry');
  try { console.log(summary(runTally({ root: dry ? `${HERE}/dry` : HERE, keyDir: dry ? `${HERE}/dry/key` : KEYDIR, dry }))); } catch (e) { console.log(`TALLY REFUSED: ${e.message}`); process.exit(2); }
}
