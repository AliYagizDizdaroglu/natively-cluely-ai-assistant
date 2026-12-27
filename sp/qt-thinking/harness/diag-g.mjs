// Diagnostic only (not part of the frozen tally): prints the G-rule parts per arm and class. Ids and counts only.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLASSES } from './config.mjs';
import { makeRounds } from './lib/schedule.mjs';
import { buildData } from './tally.mjs';
import { gRule, idsFor } from './lib/tally-core.mjs';
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'out');
const decisions = JSON.parse(fs.readFileSync(path.join(out, 'decisions.json'), 'utf8'));
const prompts = JSON.parse(fs.readFileSync(path.join(out, 'prompts-ids.json'), 'utf8')), ids = prompts.classes;
const roundOf = Object.fromEntries(makeRounds(ids).flatMap((r, i) => r.map((id) => [id, i])));
const data = buildData({ out, g1: path.join(out, 'g1'), g2: path.join(out, 'g2'), cueG1: path.join(out, 'cue-g1'), cueG2: path.join(out, 'cue-g2'), decisions, ids, roundOf, penalties: decisions.penalties ?? {}, order: prompts.timeline });
for (const X of ['LOW', 'LOW-ns']) for (const c of CLASSES) {
  const g = gRule(data, X, idsFor(data, X).ids[c]);
  console.log(X, c, JSON.stringify({ holes: g.holes, cueWrong: g.cueWrong, holesFail: g.holesFail, cueFail: g.cueFail, leakIds: g.leakIds, calFail: g.calFail }));
}
for (const a of data.arms) { const leakAll = Object.entries(data.recs[a]).filter(([, r]) => r.leak?.deciding).map(([id, r]) => `${id}:${Object.keys(r.leak).join('/')}`); console.log('leaks', a, leakAll.join(' ')); }
