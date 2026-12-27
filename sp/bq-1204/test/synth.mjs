// Synthetic night for the tally tests: block files (header + records), blind KEY, verdicts, events. No real data.
import { ROSTERS } from '../lib/gates.mjs';

export function mkRosters() {
  const mk = (n, f) => { const ids = Array.from({ length: n }, (_, i) => `x${i}`); return { ids, meta: Object.fromEntries(ids.map((id, i) => [id, f(i)])) }; };
  return {
    b1: mk(43, (i) => ({ class: i < 20 ? 'E' : i < 29 ? 'H' : i < 38 ? 'QF' : 'AF', level: i < 29 ? 'main' : 'followup', topic: 't' })),
    h40d: mk(44, (i) => ({ level: ['followup', 'reasoning', 'coding', 'design', 'cloud', 'verbal', 'sql'][i % 7], topic: i % 11 === 0 ? 'Algorithms & data structures, spoken' : 'other' })),
    s50m: mk(39, (i) => ({ level: ['followup', 'reasoning', 'coding', 'codingHeavy', 'design', 'cloud', 'verbal'][i % 7], topic: 'z' })),
  };
}
const rec = (id, roster, mode, over = {}) => ({ id, roster, mode, status: 'ok', ttft: 120, total: 3000, words: 40, spoken: 'an answer', checks: { budget: true, nonempty: true, ends_cleanly: true }, flags: { garbage: false, language: false, runaway: false, leak: false, empty: false }, cacheHit: true, fullRead: false, promptTokens: 5000, promptTotal: 5000, cachedTokens: 0, promptMs: 100, tokPerS: 40, reqErrors: 0, ...over });
const SPEC = { 1: ['Q', 1, 'NAT'], 2: ['B', 1, 'NAT'], 3: ['B', 2, 'ER'], 6: ['Q', 2, 'ER'], 9: ['B', 3, 'NAT'], 10: ['Q', 3, 'NAT'], 11: ['Q', 4, 'NAT'], 12: ['B', 4, 'NAT'] };

// opts: bGoodFn(id, roster, repeat) -> 'g'|'k'|'w'|undefined (undefined = no verdict); overrides on blocks via `edit(block)`.
export function synth(R, { good = () => 'g', qGood = () => 'g', edit = () => {}, extraBlocks = [], events = [] } = {}) {
  const blocks = [], key = {}, verdicts = {}, tagOf = (b, r) => `t${b}${r === 'b1' ? 'a' : r === 'h40d' ? 'b' : 'c'}`;
  const add = (b) => { edit(b); blocks.push(b); };
  for (const [no, [model, repeat, mode]] of Object.entries(SPEC)) {
    const records = [];
    for (const r of ROSTERS) for (const id of R[r].ids) records.push(rec(id, r, mode, { ttft: model === 'B' ? (mode === 'ER' ? 500 : 3000) : (mode === 'ER' ? 300 : 2500), tokPerS: model === 'B' ? 39 : 23, fullRead: false }));
    add({ header: { blockNo: +no, id: `b${no}`, model, mode, repeat, kind: mode === 'ER' ? 'ER-quality' : 'NAT-quality', status: 'complete', startedAtMs: +no * 1000, baselineMB: 600, peakMB: model === 'B' ? 9300 : 14100, onGpu: true, restarts: 0, ollamaVersion: '0.13.0' }, records });
  }
  for (const [no, model] of [[4, 'B'], [5, 'Q']]) {
    const records = R.b1.ids.map((id, i) => rec(id, 'b1', 'COLD', { ttft: model === 'B' ? 6800 : 6500, promptTotal: 5000, promptTokens: 5000, cachedTokens: 0, promptMs: 6000 }));
    add({ header: { blockNo: no, id: `b${no}`, model, mode: 'SPEED', kind: 'speed', status: 'complete', startedAtMs: no * 1000, baselineMB: 600, peakMB: model === 'B' ? 9300 : 14100, onGpu: true, restarts: 0 }, records });
  }
  for (const [no, model] of [[7, 'Q'], [8, 'B']]) {
    const records = R.b1.ids.filter((_, i) => i % 3 === 0).map((id) => rec(id, 'b1', 'LOAD', { ttft: model === 'B' ? 800 : 400, fps: model === 'B' ? 28 : 29, tokPerS: model === 'B' ? 38 : 22 }));
    add({ header: { blockNo: no, id: `b${no}`, model, mode: 'LOAD', kind: 'LOAD', status: 'complete', startedAtMs: no * 1000, baselineMB: 600, peakMB: 15000, onGpu: true, restarts: 0, broadcastStarted: true, baselineFps: 30, effect: 'on' }, records });
  }
  for (const b of extraBlocks) add(b);
  // verdicts + KEY for every complete quality block (latest per model/repeat wins)
  const latest = new Map();
  for (const b of blocks) { const h = b.header; if (['NAT-quality', 'ER-quality'].includes(h.kind) && h.status === 'complete') { const k = `${h.model}${h.repeat}`; if (!latest.has(k) || latest.get(k).header.startedAtMs < h.startedAtMs) latest.set(k, b); } }
  for (const b of latest.values()) for (const r of ROSTERS) {
    const tag = tagOf(b.header.blockNo + (b.header.rerunOf ? 100 : 0), r); const v = {};
    for (const id of R[r].ids) { const c = (b.header.model === 'B' ? good : qGood)(id, r, b.header.repeat); if (c === undefined) continue; v[id] = { correctness: c === 'w' ? 0 : c === 'g' ? 2 : 1, on_topic: c === 'w' ? 2 : 2, delivery: 2 }; if (c === 'k') v[id].correctness = 1; }
    key[tag] = { model: b.header.model, repeat: b.header.repeat, mode: b.header.mode, roster: r, block: b.header.id, kind: 'quality' }; verdicts[tag] = v;
  }
  // calibration re-grades of the b1 file of r1 for each model: identical verdicts
  for (const [model, no] of [['B', 2], ['Q', 1]]) { const tag = tagOf(no, 'b1'); key[`cal${model}`] = { model, repeat: 1, mode: 'NAT', roster: 'b1', block: `b${no}`, kind: 'calib', of: tag }; verdicts[`cal${model}`] = JSON.parse(JSON.stringify(verdicts[tag])); }
  return { blocks, key, verdicts, events, tagOf };
}
