// F6 (AMENDMENT-r3 rev 4 line 59): live40 late-echo false-drop scan against the BUILT ChipDeduper (dist, ea9cfa60).
// Every roster question is a Live claim, in chain order, 40 s apart; each is checked with answeredDuplicate() BEFORE admit+markAnswered,
// as main.ts does for a Live claim. A 'late-echo' (or 'stale-mark') on a roster item = a false drop (the roster has no real repeats).
// Calibration: (a) re-asking an answered question 70 s later must drop; (b) the same text from STT must not drop. Prints ids/counts only.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const MAIN = 'C:/Users/sotka/OneDrive/Masaüstü/natively-cluely-ai-assistant';
const require = createRequire(import.meta.url);
const { ChipDeduper } = require(`${MAIN}/dist-electron/electron/services/ChipDeduper.js`);
const { LIVE40 } = await import(pathToFileURL(`${MAIN}/electron/test/golden/live40.questions.mjs`).href);
const qOf = (it) => it.question ?? it.q ?? it.text;
if (!LIVE40.every((it) => typeof qOf(it) === 'string')) throw new Error('roster items lack a question field: ' + Object.keys(LIVE40[0]));

let t = 0; const d = new ChipDeduper({ now: () => t });
const drops = [];
for (const it of LIVE40) {
  t += 40_000;
  const cand = { question: qOf(it), source: 'live' };
  const dup = d.answeredDuplicate(cand);
  if (dup) { drops.push(`${it.id}:${dup.reason}`); continue; }
  const a = d.admit(cand);
  if (a.admitted) d.markAnswered(a.id); else drops.push(`${it.id}:admit-dup`);
}
console.log(`ROSTER SCAN: ${LIVE40.length} items, false drops ${drops.length}${drops.length ? ' [' + drops.join(', ') + ']' : ''}`);

// calibration: a long main question re-asked 70 s after its answer
const longQ = LIVE40.map(qOf).find((q) => q.split(/\s+/).length >= 10);
t = 0; const c = new ChipDeduper({ now: () => t });
const a1 = c.admit({ question: longQ, source: 'live' }); c.markAnswered(a1.id);
t += 70_000;
const live = c.answeredDuplicate({ question: longQ, source: 'live' });
const stt = c.answeredDuplicate({ question: longQ, source: 'whisper' });
console.log(`CAL known echo (Live, +70 s): ${live?.reason ?? 'none'} (want late-echo) | same text from STT: ${stt?.reason ?? 'none'} (want none)`);
console.log(live?.reason === 'late-echo' && !stt ? 'CAL OK' : 'CAL FAILED');
