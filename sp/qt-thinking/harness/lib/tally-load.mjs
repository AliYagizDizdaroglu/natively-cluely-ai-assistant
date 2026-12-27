// Builds the tally's data object from a run folder and the graded batches. Reads files; never prints text. REFUSES on anything missing (grading incomplete, a key without a verdict).
import fs from 'node:fs';
import path from 'node:path';
import { ledgerRead, blockStates } from './schedule.mjs';
import { readRec } from './store.mjs';
import { readKey } from '../export.mjs';
import { CLASSES, classOfId } from '../config.mjs';

const J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

/** final records: per arm, the records of every block with status 'ok', taken at that block's last attempt. rounds[arm] = rounds with an ok block. */
export function loadRun(outDir, { ids, roundOf, arms }) {
  const st = blockStates(ledgerRead(outDir)), recs = {}, rounds = {}, root = path.join(outDir, 'records');
  for (const arm of arms) {
    recs[arm] = {}; rounds[arm] = [];
    for (const [k, s] of Object.entries(st)) {
      const [r, a] = [Number(k.split('|')[0]), k.split('|').slice(1).join('|')]; if (a !== arm || s.status !== 'ok') continue;
      rounds[arm].push(r);
      for (const id of CLASSES.flatMap((c) => ids[c]).filter((i) => roundOf[i] === r)) {
        const f = path.join(root, arm, `${id}.a${s.lastAttempt}.json`); if (!fs.existsSync(f)) throw new Error(`REFUSED: block ${arm} round ${r} is ok but ${id}.a${s.lastAttempt} is missing`);
        recs[arm][id] = { ...readRec(root, arm, id, s.lastAttempt), id, arm, cls: classOfId(id) };
      }
    }
    rounds[arm].sort();
  }
  return { recs, rounds, states: st };
}

/** verdicts of one batch root -> { arm: { id: grade } }, with a flag whether every KEY tag has a verdict file. */
export function loadVerdicts(root, labelOf = (v) => v) {
  const key = readKey(root), keyRaw = J(path.join(root, 'blind', 'KEY.json')), out = {}; let complete = true;
  for (const tag of Object.keys(keyRaw)) {
    const f = path.join(root, 'grade', 'verdicts', `${tag}.json`); if (!fs.existsSync(f)) { complete = false; continue; }
    const v = J(f);
    for (const [id, m] of Object.entries(keyRaw[tag])) { if (!v[id]) throw new Error(`REFUSED: verdict file ${tag} has no entry for ${id}`); (out[m.arm] ??= {})[id] = labelOf(v[id]); }
  }
  void key; return { grades: out, complete };
}
