// q4-1210 night step 1: the soak id list (PREREG 1.2) and the request schedule. Ids fixed now: the 20 q4-1209 S1 ids in S1 order, then 40 more = the other 106 roster
// ids (roster order b1, h40d, s50m, ids as listed) shuffled with seed 12103 using the q4-1209 harness rng and the q4-1209 export-q4 Fisher-Yates, first 40.
// 60 distinct prompts, the same order in U0 and U1 (paired by slot). U1-P: the same list from the top, 24 requests, one start every 20 s for 8 min.
import { STEP1 } from './config.mjs';
import { rng } from './harness.mjs';

export function shuffle(arr, seed) { const a = arr.slice(), r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function soakIds(rosters) {
  const all = ['b1', 'h40d', 's50m'].flatMap((r) => rosters[r].ids.map((id) => ({ roster: r, id })));
  const idList = all.map((x) => x.id);
  if (new Set(idList).size !== idList.length) throw new Error('REFUSED: an id occurs in two rosters');
  for (const id of STEP1.soakTop20) if (!idList.includes(id)) throw new Error(`REFUSED: soak id ${id} is not in the roster`);
  const rest = all.filter((x) => !STEP1.soakTop20.includes(x.id));
  if (rest.length !== 106) throw new Error(`REFUSED: ${rest.length} remaining roster ids, PREREG says 106`);
  const first = STEP1.soakTop20.map((id) => all.find((x) => x.id === id));
  return [...first, ...shuffle(rest, STEP1.extraSeed).slice(0, STEP1.extraN)].map((x) => ({ mode: 'NAT', roster: x.roster, id: x.id }));
}
export const u1pItems = (items) => items.slice(0, STEP1.holdN);

// one request START every startEveryMs from t0; a request still running delays the next (recorded as `delayed`)
export const plannedStart = (t0, i) => t0 + i * STEP1.startEveryMs;
export function nextStart({ t0, i, now }) { const planned = plannedStart(t0, i); return { at: Math.max(planned, now), delayed: now > planned }; }
