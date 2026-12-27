// Rounds, rotation and the resume ledger (PREREG section 7, C6). Pure except for the ledger file helpers.
import fs from 'node:fs';
import path from 'node:path';
import { rng } from './stats.mjs';
import { CLASSES, ROUNDS, ROTATE_STEP, BASE_ORDER, SEEDS } from '../config.mjs';

// Fisher-Yates with the lab's mulberry32, as q4-1210 soak.mjs shuffle
export function shuffle(arr, seed) { const a = arr.slice(), r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// 4 rounds, stratified by class. Within each class the ids are shuffled (seed 12154); the classes are then dealt in the order RE, RH, EF with ONE round pointer that continues across
// classes (rev2 N3). A round lists its ids in the order they were dealt. With RE 20 / RH 18 / EF 6: RE 5/5/5/5, RH 5/5/4/4, EF 1/1/2/2 = 11 per round.
export function makeRounds(classes, seed = SEEDS.rounds, rounds = ROUNDS) {
  const out = Array.from({ length: rounds }, () => []); let ptr = 0;
  for (const c of CLASSES) for (const id of shuffle(classes[c] ?? [], seed)) { out[ptr % rounds].push(id); ptr++; }
  return out;
}
// round r starts at index 3r mod 8 of the base order and wraps; a dropped arm's block is skipped, the rest keep their order
export function armOrder(round, kept = BASE_ORDER, base = BASE_ORDER) {
  const s = (ROTATE_STEP * round) % base.length;
  return [...base.slice(s), ...base.slice(0, s)].filter((a) => kept.includes(a));
}

// ---- ledger: JSON lines, append-only. Resume state is derived from it; record files are the data, the ledger is the truth about blocks. ----
export const ledgerPath = (root) => path.join(root, 'ledger.jsonl');
export function ledgerAppend(root, ev, now = Date.now) { fs.mkdirSync(root, { recursive: true }); fs.appendFileSync(ledgerPath(root), `${JSON.stringify({ t: new Date(now()).toISOString(), ...ev })}\n`); }
export function ledgerRead(root) { const f = ledgerPath(root); if (!fs.existsSync(f)) return []; return fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }
// per (round, arm): { attempts: n, status: 'ok' | 'void' | 'inconclusive' | 'running' | null, lastAttempt, reasons[] }
export function blockStates(events) {
  const S = {};
  for (const e of events) {
    if (e.kind !== 'block-start' && e.kind !== 'block-end') continue;
    const k = `${e.round}|${e.arm}`, s = (S[k] ??= { attempts: 0, status: null, lastAttempt: 0, reasons: [] });
    if (e.kind === 'block-start') { s.lastAttempt = e.attempt; s.attempts = Math.max(s.attempts, e.attempt); s.status = 'running'; }
    else { s.status = e.status; s.lastAttempt = e.attempt; if (e.reason) s.reasons.push(e.reason); }
  }
  return S;
}
// what the run does with a block now: skip (done), run attempt n (first, resume of an interrupted one, or the rerun after a void), or give up (inconclusive)
export function nextBlockAction(state, maxAttempts = 2) {
  if (!state || state.status === null) return { action: 'run', attempt: 1 };
  if (state.status === 'ok' || state.status === 'inconclusive') return { action: 'skip' };
  if (state.status === 'running') return { action: 'run', attempt: state.lastAttempt };   // interrupted: finish THIS attempt, the existing records are kept
  return state.lastAttempt >= maxAttempts ? { action: 'inconclusive' } : { action: 'run', attempt: state.lastAttempt + 1 };
}
export const roundComplete = (states, round, arms) => arms.every((a) => ['ok', 'inconclusive'].includes(states[`${round}|${a}`]?.status));
