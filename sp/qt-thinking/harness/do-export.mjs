// One-off blind export (README section 3). bestCap = none (LEDGER 18:57) -> g2 = OFF-a + LOW. Ids and counts only on stdout.
import fs from 'node:fs';
import path from 'node:path';
import { OUT_DIR, DIST, CLASSES, PROMPTS_F2 } from './config.mjs';
import { exportBatch, itemsOf, SEED } from './export.mjs';
import { makeRounds } from './lib/schedule.mjs';
import { loadRun } from './lib/tally-load.mjs';
import { loadCueRuleToUser } from './lib/app-chain.mjs';
import { realJudgeExport } from '../../q4-1207/grade-kit/export-lean.mjs';

const out = OUT_DIR, J = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const decisions = J(path.join(out, 'decisions.json')), pl = J(path.join(out, 'prompts-ids.json')), ids = pl.classes;
const arms = decisions.keptArms, rounds = makeRounds(ids), roundOf = Object.fromEntries(rounds.flatMap((r, i) => r.map((id) => [id, i])));
const { recs } = loadRun(out, { ids, roundOf, arms });

// question text and the 23 cue ids from the frozen F2 capture (same file the run used: sha in prompts-ids.json is checked by the run)
if (pl.file !== 'F2') throw new Error(`REFUSED: prompts-ids.json names ${pl.file}, expected F2`);
const D = path.dirname(PROMPTS_F2), P = J(PROMPTS_F2), allIds = Object.keys(P), questions = {};
for (const f of fs.readdirSync(D).filter((f) => /^interview60\.answers\..*\.json$/.test(f))) for (const [id, v] of Object.entries(J(path.join(D, f)))) if (typeof v?.q === 'string') { if (questions[id] && questions[id] !== v.q) throw new Error(`REFUSED: question text of ${id} differs between answer files`); questions[id] = v.q; }
const missing = allIds.filter((i) => !questions[i]); if (missing.length) throw new Error(`REFUSED: no question text for ${missing.join(',')}`);
const toCue = loadCueRuleToUser(DIST), CUE_IDS = allIds.filter((id) => toCue(P[id].system, P[id].user).system !== P[id].system);
if (CUE_IDS.length !== 23) throw new Error(`REFUSED: ${CUE_IDS.length} cue ids, expected 23`);
void CLASSES;

const g2Arms = ['OFF-a', 'LOW'];   // bestCap none
const run = (name, root, kind, a, seed, orderSeed, minFiles, opts) => {
  const { items, holes } = itemsOf(recs, a, opts);
  const r = exportBatch({ root: path.join(out, root), kind, items, holes, questions, seed, orderSeed, minFiles, judgeExport: kind === 'answers' ? realJudgeExport : null });
  console.log(`${name}: items ${r.answers} holes ${r.holes} files ${r.files}`);
};
run('g1', 'g1', 'answers', arms, SEED.g1, SEED.g1Order, 8);
run('g2', 'g2', 'answers', g2Arms, SEED.g2, SEED.g2, 4);
run('cue-g1', 'cue-g1', 'cues', arms, SEED.cueG1, SEED.cueG1Order, 8, { cue: CUE_IDS });
run('cue-g2', 'cue-g2', 'cues', g2Arms, SEED.cueG2, SEED.cueG2, 3, { cue: CUE_IDS });
