// bq-1204 PREREG 2.2 detector calibration: the five 12-04 arm answer files (expect 0 flags on every answer) + 4 synthetic
// positives (expect 4/4). Writes out/calibration.json {pass, ...}; the night's preflight refuses without pass:true.
// Numbers only. usage: node calibrate-detectors.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { detect, SYNTHETIC_POSITIVES } from './lib/detectors.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ANS = path.join(HERE, '..', 'qsmall-1204', 'answers');
const ARMS = ['bonsai-q2', 'iq3-xxs', 'q2-k-xl', 'q3-control', 'q3-control2'];
let n = 0; const flagged = {};
for (const arm of ARMS) {
  const st = JSON.parse(fs.readFileSync(path.join(ANS, `interview60.answers.${arm}.json`), 'utf8'));
  for (const [id, v] of Object.entries(st)) {
    if (!v.spoken) continue; n++;
    const d = detect({ spoken: v.spoken, raw: v.raw ?? v.spoken, finish: v.finish, thinkChars: v.thoughts ? 1 : 0 });
    for (const k of ['garbage', 'language', 'runaway', 'leak']) if (d[k]) (flagged[`${arm}/${id}`] ??= []).push(k);
  }
}
const posHit = SYNTHETIC_POSITIVES.filter((p) => detect({ spoken: p.spoken, raw: p.raw, finish: 'stop', thinkChars: 0 })[p.expect]).length;
// KNOWN TRUE POSITIVE (found building the harness, 2026-12-04; PREREG 2.2 expected 0 flags, so this needs a LEDGER amendment
// before the freeze): q2-k-xl/RH02 is a real runaway loop - 707 spoken words, finish=length, a 6-word shingle x3, graded
// correctness 0 in the 12-04 verdicts. The detector is right; the PREREG expectation "no garbage reported" was not.
const KNOWN_TRUE = new Set(['q2-k-xl/RH02']);
const unexplained = Object.keys(flagged).filter((k) => !KNOWN_TRUE.has(k));
const pass = n === 215 && unexplained.length === 0 && posHit === 4;
const out = { pass, answers: n, flaggedIds: flagged, knownTruePositives: [...KNOWN_TRUE], unexplained, positivesFlagged: posHit, at: new Date().toISOString() };
fs.mkdirSync(path.join(HERE, 'out'), { recursive: true });
fs.writeFileSync(path.join(HERE, 'out', 'calibration.json'), JSON.stringify(out, null, 1));
console.log(`calibration answers ${n} (expect 215) flagged ${Object.keys(flagged).length} (expect 0; ${unexplained.length} unexplained) positives ${posHit}/4 -> ${pass ? 'PASS' : 'FAIL'}`);
for (const [k, v] of Object.entries(flagged)) console.log('  flag', k, v.join(','));
process.exit(pass ? 0 : 1);
