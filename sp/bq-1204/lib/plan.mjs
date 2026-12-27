// bq-1204 block table, launch-time cut and per-block time rule (PREREG r3.1 1.4 and 5), plus the frozen-file hash gate.
import fs from 'node:fs';
import crypto from 'node:crypto';

export const FROZEN_SHA256 = 'E719E8F9AD01EDB0781285856D649A22767476E40C4AFC7CF2745D61FE6E9477';
export function verifyFrozen(file, expected = FROZEN_SHA256) {
  const h = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').toUpperCase();
  if (h !== expected.toUpperCase()) throw new Error(`REFUSED: ${file} sha256 ${h} != frozen ${expected}`);
  return h;
}

// no, model (Q Qwen / B Bonsai), kind, mode, repeat, e = expected minutes, s = model-load minutes, broadcast = frozen ON (7-8).
export const BLOCKS = [
  { no: 0, label: 'preflight', kind: 'preflight', e: 15, s: 0 },
  { no: 1, label: 'Q r1', model: 'Q', kind: 'NAT-quality', mode: 'NAT', repeat: 1, e: 25, s: 1 },
  { no: 2, label: 'B r1', model: 'B', kind: 'NAT-quality', mode: 'NAT', repeat: 1, e: 27, s: 1, erProbe: true },
  { no: 3, label: 'B r2', model: 'B', kind: 'ER-quality', mode: 'ER', repeat: 2, e: 33, s: 1 },
  { no: 4, label: 'B speed', model: 'B', kind: 'speed', mode: 'SPEED', e: 15, s: 1, ovl: true },
  { no: 5, label: 'Q speed', model: 'Q', kind: 'speed', mode: 'SPEED', e: 15, s: 1, ovl: true },
  { no: 6, label: 'Q r2', model: 'Q', kind: 'ER-quality', mode: 'ER', repeat: 2, e: 33, s: 1 },
  { no: 7, label: 'Q load', model: 'Q', kind: 'LOAD', mode: 'LOAD', e: 13, s: 1, broadcast: true },
  { no: 8, label: 'B load', model: 'B', kind: 'LOAD', mode: 'LOAD', e: 11, s: 1, broadcast: true },
  { no: 9, label: 'B r3', model: 'B', kind: 'NAT-quality', mode: 'NAT', repeat: 3, e: 25, s: 1 },
  { no: 10, label: 'Q r3', model: 'Q', kind: 'NAT-quality', mode: 'NAT', repeat: 3, e: 25, s: 1 },
  { no: 11, label: 'Q r4', model: 'Q', kind: 'NAT-quality', mode: 'NAT', repeat: 4, e: 25, s: 1, pair: true },
  { no: 12, label: 'B r4', model: 'B', kind: 'NAT-quality', mode: 'NAT', repeat: 4, e: 25, s: 1, pair: true },
  { no: 14, label: 'coding info', model: 'BQ', kind: 'coding', mode: 'CODING', e: 20, s: 2 },
].map((b) => ({ broadcast: false, ...b }));
export const kindOf = (no) => BLOCKS.find((b) => b.no === no).kind;
export const rosterOrder = (repeat) => [['b1', 'h40d', 's50m'], ['h40d', 's50m', 'b1'], ['s50m', 'b1', 'h40d'], ['b1', 'h40d', 's50m']][repeat - 1];

const eOf = (b, ovl) => (b.kind === 'speed' && !ovl ? 10 : b.e);
// E(set) = sum(1.1 * e_b + s_b); nos = block numbers in the set (0 has no load).
export function expectedE({ nos, ovl }) { return nos.reduce((a, no) => { const b = BLOCKS.find((x) => x.no === no); return a + 1.1 * eOf(b, ovl) + b.s; }, 0); }

// Launch-time cut (PREREG 1.4): T minutes available. Drops 14 -> OVL items of 4/5 -> the 11+12 pair, stopping as soon as E <= T.
export function planLaunch({ T }) {
  let nos = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14], ovl = true; const dropped = [];
  const E = () => expectedE({ nos, ovl });
  const steps = [['14', () => { nos = nos.filter((n) => n !== 14); }], ['OVL', () => { ovl = false; }], ['11+12', () => { nos = nos.filter((n) => n !== 11 && n !== 12); }]];
  for (const [name, f] of steps) { if (E() <= T) break; f(); dropped.push(name); }
  const blocks = BLOCKS.filter((b) => b.no !== 0 && nos.includes(b.no)).map((b) => (b.kind === 'speed' ? { ...b, ovl } : { ...b }));
  return { blocks, dropped, E: E(), T, overrun: E() > T };
}

// Per-block time rule: blocks = the block (or the 11+12 pair); history = {kind: last duration in minutes}.
export function canStart({ blocks, leftMin, history }) {
  const need = blocks.reduce((a, b) => a + 1.1 * (history[b.kind] ?? eOf(b, b.ovl !== false)), 0);
  return need <= leftMin;
}

// --stop-at HH:MM -> the next local occurrence after now.
export function parseStopAt(s, now = new Date()) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); if (!m || +m[1] > 23 || +m[2] > 59) throw new Error(`bad --stop-at "${s}" (want HH:MM)`);
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), +m[1], +m[2]);
  if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
  return d;
}
