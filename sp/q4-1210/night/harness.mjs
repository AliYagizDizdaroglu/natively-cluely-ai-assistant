// q4-1210 night: the ONE place stats / helper code of the q4-1206 harness is reached; it is COPIED into lib/ (q4-1206 is never edited or imported at run time).
export { rng, p90, p10, pct, median } from './lib/stats.mjs';
export { selectOllamaRunnerPids, selectBonsaiPids, bonsaiOnGpu, psEmpty, effectStateFromLog, newestLog, parseSmiLine, parseSmiNumber } from './lib/real-helpers.mjs';
export { makeLlamaClient } from './lib/clients.mjs';

// as q4-1206 gates.mjs classOf: wrong = correctness 0 or on_topic 0; good (acceptable) = 2 and 2; else weak
export const classOf = ({ correctness, on_topic }) => (correctness === 0 || on_topic === 0 ? 'w' : correctness === 2 && on_topic === 2 ? 'g' : 'k');
// as q4-1206 plan.mjs rosterOrder
export const rosterOrder = (repeat) => [['b1', 'h40d', 's50m'], ['h40d', 's50m', 'b1'], ['s50m', 'b1', 'h40d'], ['b1', 'h40d', 's50m']][repeat - 1];
// as q4-1206 replay.mjs blockItems for mode NAT
export const natItems = (repeat, rosters) => rosterOrder(repeat).flatMap((r) => rosters[r].ids.map((id) => ({ mode: 'NAT', roster: r, id })));
