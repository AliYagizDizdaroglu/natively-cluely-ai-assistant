// lv-1205 step 1: items + clips (PREREG.frozen.md sections 1 and 3). No network, no model. Prints ids and counts only (never question text).
//  - scored set = the 126 (roster, id) records of the Qwen files b1.json / b10.json (they must be the same set), per roster run folder;
//  - chains from each flight's timeline (a main + its follow-ups), trimmed so a not-scored parent is played and a not-scored leaf is not;
//  - class: live40 = live40/items.json `class` (E / H / QF+AF), holdout40 / scenario50 = timeline `level` (followup = FU, else HARD);
//  - every clip: <roster>-tts-local/<id>.wav is accepted only if its <id>.txt equals the item text (whitespace-normalised); on mismatch the clip is cut
//    from the roster WAV at the timeline startSec for clipSecs; both fail = noAudio (the item leaves every arm).
// Writes items.json and clips/<id>.wav + clips/manifest.json. Refuses on any count that differs from PREREG section 1.
//   node prep.mjs
import fs from 'node:fs';
import { MAIN, SP, HERE, RUNS, GOLDEN, ROSTERS, QWEN_FILES, CAPTURED_HIGH, sha12 } from './lib/paths.mjs';
import { deriveChains, trimChain, classOf, norm } from './lib/items-core.mjs';
import { cutWavFile, wavSeconds } from './lib/wav.mjs';

const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const CLIPS = `${HERE}/clips`;
fs.mkdirSync(CLIPS, { recursive: true });

const qwen = Object.fromEntries(Object.entries(QWEN_FILES).map(([k, f]) => [k, J(f).records]));
const ids = (recs) => new Set(recs.map((r) => `${r.roster}:${r.id}`));
const a = ids(qwen['QWEN-r1']), b = ids(qwen['QWEN-r3']);
if (a.size !== 126 || b.size !== 126 || [...a].some((x) => !b.has(x))) throw new Error(`Qwen r1 / r3 record sets differ or are not 126 (${a.size}, ${b.size})`);

const live40 = J(`${SP}/live40/items.json`);
const l40class = Object.fromEntries(live40.items.map((i) => [i.id, i.class]));
const items = [], chains = [], manifest = {}, report = { clipsTts: 0, clipsCut: 0, noAudio: [], txtMismatch: [], txtMissing: [], durationOff: [], notScoredPlayed: [], notScoredDropped: [], gemEmpty: [] };
const seenIds = new Set();

for (const R of ROSTERS) {
  const dir = `${RUNS}/${R.run}`;
  const tl = J(`${dir}/interview60.timeline.json`);
  const prompts = J(`${dir}/interview60.prompts.json`);
  const gem = J(`${dir}/${CAPTURED_HIGH}`);
  const scored = new Set([...a].filter((x) => x.startsWith(`${R.qwenRoster}:`)).map((x) => x.split(':')[1]));
  if (scored.size !== R.expected) throw new Error(`${R.roster}: ${scored.size} Qwen-scored items, PREREG says ${R.expected}`);
  const T = Object.fromEntries(tl.items.map((i) => [i.id, i]));
  for (const id of scored) {
    if (!T[id]) throw new Error(`${R.roster}: scored ${id} not in the flight timeline`);
    if (!gem[id]) throw new Error(`${R.roster}: scored ${id} has no captured-high record (the GEM arm must cover all 126)`);
    if (!gem[id].spoken?.trim()) report.gemEmpty.push(id);   // an empty spoken is a GEM hole (PREREG section 5), not a prep failure
    if (!prompts[id]) throw new Error(`${R.roster}: scored ${id} has no captured prompt`);
  }
  let derived = deriveChains(tl.items);
  if (R.roster === 'live40') {      // cross-check against the live40 chain list the earlier Live work used
    const ref = live40.chains.map((c) => c.items);
    if (JSON.stringify(ref) !== JSON.stringify(derived)) throw new Error('live40: timeline-derived chains differ from live40/items.json chains');
  }
  let n = 0;
  for (const ids_ of derived) {
    const t = trimChain(ids_, scored);
    if (!t) { report.notScoredDropped.push(...ids_); continue; }
    n++;
    const chainId = `${R.tag}${String(n).padStart(2, '0')}`;
    for (const x of ids_.slice(t.played.length)) report.notScoredDropped.push(x);
    for (const x of t.played) if (!scored.has(x)) report.notScoredPlayed.push(x);
    const systemFrom = t.played.find((x) => prompts[x]);
    if (!systemFrom) throw new Error(`${chainId}: no captured prompt in the chain`);
    const u = prompts[systemFrom].user;
    if (!prompts[systemFrom].system || u.indexOf('CONTEXT:') < 0 || u.indexOf('USER QUESTION:') < u.indexOf('CONTEXT:')) throw new Error(`${chainId}: CONTEXT / USER QUESTION markers missing in ${systemFrom}`);
    chains.push({ chain: chainId, roster: R.roster, run: R.run, items: t.played, scored: t.scored, systemFrom });
    for (const x of t.played) {
      if (seenIds.has(x)) throw new Error(`id ${x} occurs in two rosters`);
      seenIds.add(x);
      const it = T[x], isScored = scored.has(x);
      const cls = isScored ? classOf({ roster: R.roster, item: it, live40Class: l40class[x] }) : null;
      const q = it.q;
      // clip
      const tts = `${GOLDEN}/${R.roster}-tts-local`;
      const out = `${CLIPS}/${x}.wav`;
      let origin = null, reason = null;
      if (!fs.existsSync(`${tts}/${x}.wav`) || !fs.existsSync(`${tts}/${x}.txt`)) { reason = 'missing'; report.txtMissing.push(x); }
      else if (norm(fs.readFileSync(`${tts}/${x}.txt`, 'utf8')) !== norm(q)) { reason = 'text differs'; report.txtMismatch.push(x); }
      else { fs.copyFileSync(`${tts}/${x}.wav`, out); origin = 'tts-local'; report.clipsTts++; }
      if (!origin) {
        try { fs.writeFileSync(out, cutWavFile(`${GOLDEN}/${R.roster}.wav`, it.startSec, it.clipSecs)); origin = 'cut'; report.clipsCut++; }
        catch (e) { reason = `${reason}; cut failed: ${e.message}`; report.noAudio.push(x); }
      }
      let seconds = null, hash = null;
      if (origin) {
        const buf = fs.readFileSync(out); seconds = +wavSeconds(buf).toFixed(3); hash = sha12(buf);
        if (Math.abs(seconds - it.clipSecs) > 0.15) report.durationOff.push(`${x} ${seconds}s vs ${it.clipSecs.toFixed(3)}s`);
      }
      manifest[x] = { path: origin ? out : null, origin, seconds, sha12: hash, timelineSecs: +it.clipSecs.toFixed(3), reason };
      items.push({ id: x, roster: R.roster, run: R.run, chain: chainId, scored: isScored, cls, level: it.level, topic: it.topic ?? null, q, noAudio: !origin });
    }
  }
}
const sc = items.filter((i) => i.scored);
const cnt = (c) => sc.filter((i) => i.cls === c).length;
if (sc.length !== 126 || cnt('EASY') !== 20 || cnt('HARD') !== 60 || cnt('FU') !== 46) throw new Error(`class totals ${sc.length} / EASY ${cnt('EASY')} / HARD ${cnt('HARD')} / FU ${cnt('FU')} differ from PREREG section 1 (126 / 20 / 60 / 46)`);
fs.writeFileSync(`${HERE}/items.json`, JSON.stringify({ note: 'lv-1205: scored = the Qwen-covered set; a played-unscored item keeps its chain intact', chains, items }, null, 1));
fs.writeFileSync(`${CLIPS}/manifest.json`, JSON.stringify({ clips: manifest }, null, 1));
fs.writeFileSync(`${HERE}/prep.report.json`, JSON.stringify(report, null, 1));
console.log(`items: ${items.length} played (${sc.length} scored: EASY ${cnt('EASY')}, HARD ${cnt('HARD')}, FU ${cnt('FU')}), chains ${chains.length}`);
console.log(`played but not scored (parent of a scored follow-up): ${report.notScoredPlayed.join(', ') || 'none'}`);
console.log(`not scored and not played: ${report.notScoredDropped.join(', ') || 'none'}`);
console.log(`clips: ${report.clipsTts} from the tts-local folders, ${report.clipsCut} cut from the roster WAV`);
console.log(`txt vs item text: ${report.txtMismatch.length} mismatches${report.txtMismatch.length ? ' (' + report.txtMismatch.join(', ') + ')' : ''}, ${report.txtMissing.length} missing${report.txtMissing.length ? ' (' + report.txtMissing.join(', ') + ')' : ''}`);
console.log(`GEM captured-high records with an empty spoken (a hole in that arm): ${report.gemEmpty.join(', ') || 'none'}`);
console.log(`no audio (both failed): ${report.noAudio.join(', ') || 'none'}`);
console.log(`clip duration vs timeline clipSecs off by > 0.15 s: ${report.durationOff.join('; ') || 'none'}`);
