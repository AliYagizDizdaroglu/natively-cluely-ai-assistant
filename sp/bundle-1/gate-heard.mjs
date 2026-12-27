// throwaway (bundle-1 rev 2, review B2): the cue gate on HEARD text — the dispatched question= the app pinned
// (== the capture's last [INTERVIEWER] line == lastInterviewerTurn input), ids by the harness's own play-window pairing
// (interview60.prompts.mjs readDispatches/idsForDispatches, MAIN dcefca0). The LAST dispatch per id decides
// (answer or supersede). Prints counts and ids only — never question text.
import fs from 'node:fs';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const G = `file:///${MAIN}/electron/test/golden/`;
// readDispatches + idsForDispatches copied verbatim from interview60.prompts.mjs @dcefca0 (its dist import is stale until a rebuild)
const DISPATCH = /^(\S+) \[LOG\] \[Main\] dispatch: (?:answer|supersede) source=(?:live|whisper) anchor="(?:[^"\\]|\\.)*" verdict=\w+ (?:replaces="(?:[^"\\]|\\.)*" )?question="((?:[^"\\]|\\.)*)"/gm;
const readDispatches = (log) => [...log.matchAll(DISPATCH)].map((m) => ({ at: m[1], question: JSON.parse('"' + m[2] + '"') }));
function idsForDispatches(dispatches, timeline) { const items = (timeline.items ?? []).filter((i) => (i.kind ?? 'spoken') === 'spoken' && i.playedAt); const windows = items.map((i, n) => ({ id: i.id, from: i.playedAt, to: n + 1 < items.length ? items[n + 1].playedAt : i.playedAt + 300000 })); return dispatches.map((d) => { const at = Date.parse(d.at); const w = windows.find((x) => at >= x.from && at < x.to); return w ? { id: w.id, question: d.question } : null; }).filter(Boolean); }
const { LIVE40 } = await import(G + 'live40.questions.mjs');
const S50 = Object.values(await import(G + 'scenario50.questions.mjs')).find(Array.isArray);
const wc = (t) => t.trim().split(/\s+/).filter(Boolean).length;
// The spec's gate: no cue rule iff <=12 words, no , or ;, no standalone "and", at most one "?".
const noCue = (t) => wc(t) <= 12 && !/[,;]/.test(t) && !/\band\b/i.test(t) && (t.match(/\?/g) || []).length <= 1;
const RUNS = [
  ['2026-10-07T00-22-47-router-default-r1', 'live40'],
  ['2026-10-06T23-01-59-router-smoke', 'live40'],
  ['2026-10-06T22-25-42-router-smoke', 'live40'],
  ['2026-09-22T08-22-50-s50m', 's50'],
  ['2026-10-06T01-12-56-eq', 's50'],
];
const out = {};
for (const [run, roster] of RUNS) {
  const D = `${MAIN}/electron/test/golden/interview60.runs/${run}`;
  if (!fs.existsSync(`${D}/natively_debug.log`) || !fs.existsSync(`${D}/interview60.timeline.json`)) { console.log(run, 'MISSING inputs'); continue; }
  const disp = idsForDispatches(readDispatches(fs.readFileSync(`${D}/natively_debug.log`, 'utf8')), JSON.parse(fs.readFileSync(`${D}/interview60.timeline.json`, 'utf8')));
  const last = {}; for (const d of disp) last[d.id] = d.question;
  const R = roster === 'live40' ? LIVE40 : S50;
  const key = (it) => (roster === 'live40' ? `${it.route}/${it.class}` : it.level);
  const by = {}; let flipToCue = [], flipToNoCue = [];
  for (const it of R) {
    const h = last[it.id]; const k = key(it);
    by[k] ||= { n: 0, dispatched: 0, noCueHeard: 0, noCueRoster: 0, ids: [] };
    by[k].n++; if (noCue(it.q)) by[k].noCueRoster++;
    if (h === undefined) continue;
    by[k].dispatched++;
    if (noCue(h)) { by[k].noCueHeard++; by[k].ids.push(it.id); }
    if (noCue(it.q) && !noCue(h)) flipToCue.push(it.id);
    if (!noCue(it.q) && noCue(h)) flipToNoCue.push(it.id);
  }
  console.log(`\n${run} (${roster}) dispatched ids ${Object.keys(last).length}`);
  for (const [k, v] of Object.entries(by)) console.log(`  ${k.padEnd(12)} n ${String(v.n).padStart(3)} dispatched ${String(v.dispatched).padStart(3)} noCue roster ${String(v.noCueRoster).padStart(2)} heard ${String(v.noCueHeard).padStart(2)}  ${v.ids.join(',')}`);
  console.log(`  roster no-cue -> heard cue (punctuation/fillers): ${flipToCue.length} ${flipToCue.join(',')}`);
  console.log(`  roster cue -> heard no-cue: ${flipToNoCue.length} ${flipToNoCue.join(',')}`);
  out[run] = by;
}
fs.writeFileSync(new URL('./gate-heard.out.json', import.meta.url), JSON.stringify(out, null, 1));
