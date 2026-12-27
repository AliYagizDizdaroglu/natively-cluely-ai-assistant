// C8 router-label attribution, and the loader that turns a run folder + verdict files into the tally's data (end to end on a hand-made folder).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseRouterLog, attributeTurns, calibrateAttribution } from '../lib/router-labels.mjs';
import { ledgerAppend } from '../lib/schedule.mjs';
import { exportBatch } from '../export.mjs';
import { buildData } from '../tally.mjs';
import { tallyAll } from '../lib/tally-core.mjs';
import { IDS, ROUNDS, roundOf } from './synth.mjs';

const LOG = ['[Router] turn=1 route=easy-answer reason=short q_at=1000', '[Router] turn=2 route=hard reason=long-question q_at=5100', '[Router] turn=3 route=hard reason=long-question q_at=9100', '[Router] turn=4 route=invalid q_at=13000', 'other line', '[Router] turn=5 route=hard reason=long-question q_at=17000'].join('\n');
const TL = [{ id: 'RH01', playedAt: 0 }, { id: 'RH05', playedAt: 5000 }, { id: 'RH07', playedAt: 9000 }, { id: 'RE03', playedAt: 12000 }, { id: 'RH09', playedAt: 16000 }];

test('C8: the three long-question turns map to RH05, RH07, RH09; other turns keep their labels; non-router lines are ignored', () => {
  const turns = parseRouterLog(LOG); assert.equal(turns.length, 5);
  const c = calibrateAttribution(turns, TL, ['RH05', 'RH07', 'RH09']); assert.equal(c.ok, true); const { labels } = attributeTurns(turns, TL);
  assert.deepEqual([labels.RH01, labels.RH05, labels.RE03, labels.RH09], ['easy', 'hard', 'invalid', 'hard']);
});
test('C8 calibration: a shifted timeline (play windows moved by 2 s) fails the attribution check; a missing turn fails it', () => {
  const shifted = TL.map((t) => ({ ...t, playedAt: t.playedAt + 2500 })); assert.equal(calibrateAttribution(parseRouterLog(LOG), shifted, ['RH05', 'RH07', 'RH09']).ok, false);
  assert.equal(calibrateAttribution(parseRouterLog(LOG.replace('turn=3', 'turn=3x')), TL, ['RH05', 'RH07', 'RH09']).ok, false);
  const sup = parseRouterLog(`${LOG}\n[Router] turn=6 route=hard reason=long-question superseded=yes q_at=5200`); assert.equal(attributeTurns(sup, TL).turnsOf.RH05.length, 2);
});

test('loader end to end: ledger + records + exported KEY + verdict files -> data -> labels; a missing verdict file refuses', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'qtl-')), g1 = path.join(out, 'g1'), ARMS = ['OFF-a', 'OFF-b', 'LOW'], all = [...IDS.RE, ...IDS.RH, ...IDS.EF];
  for (let r = 0; r < 4; r++) for (const a of ARMS) { ledgerAppend(out, { kind: 'block-start', round: r, arm: a, attempt: 1 }); ledgerAppend(out, { kind: 'block-end', round: r, arm: a, attempt: 1, status: 'ok' }); }
  const items = [];
  for (const a of ARMS) { fs.mkdirSync(path.join(out, 'records', a), { recursive: true }); for (const id of all) { const rec = { round: roundOf[id], status: 'ok', hole: null, fw: 1000, tAny: 300, tContent: 600, spoken: `s ${id}`, leak: { deciding: false }, firstAttempt: { status: 'ok' }, cut60: false }; fs.writeFileSync(path.join(out, 'records', a, `${id}.a1.json`), JSON.stringify(rec)); items.push({ arm: a, id, round: roundOf[id], spoken: rec.spoken }); } }
  exportBatch({ root: g1, items, questions: Object.fromEntries(all.map((i) => [i, 'q'])), seed: 1, orderSeed: 2, minFiles: 3 });
  const key = JSON.parse(fs.readFileSync(path.join(g1, 'blind', 'KEY.json'), 'utf8')); fs.mkdirSync(path.join(g1, 'grade', 'verdicts'), { recursive: true });
  const tags = Object.keys(key), write = (t) => fs.writeFileSync(path.join(g1, 'grade', 'verdicts', `${t}.json`), JSON.stringify(Object.fromEntries(Object.keys(key[t]).map((id) => [id, { correctness: 2, on_topic: 2, delivery: 2, reason: 'r' }]))));
  tags.slice(1).forEach(write); const dec = { keptArms: ARMS };
  const cueRoot = path.join(out, 'cue'), cueItems = ARMS.flatMap((a) => ['RE01', 'RH01'].map((id) => ({ arm: a, id, round: roundOf[id], cues: ['a b', 'c d'], spoken: 's' })));
  exportBatch({ root: cueRoot, kind: 'cues', items: cueItems, questions: Object.fromEntries(all.map((i) => [i, 'q'])), seed: 1, orderSeed: 2, minFiles: 3 }); fs.mkdirSync(path.join(cueRoot, 'grade', 'verdicts'), { recursive: true });
  for (const [t, m] of Object.entries(JSON.parse(fs.readFileSync(path.join(cueRoot, 'blind', 'KEY.json'), 'utf8')))) fs.writeFileSync(path.join(cueRoot, 'grade', 'verdicts', `${t}.json`), JSON.stringify(Object.fromEntries(Object.keys(m).map((id) => [id, { lines: [{ R: 2, C: id === 'RH01' ? 0 : 2, G: 2 }, { R: 2, C: 2, G: 2 }], V: 2, K: 2, D: 'yes', label: 'good' }]))));   // RH01: the grader's label says good, a line has C=0
  assert.throws(() => buildData({ out, g1, cueG1: cueRoot, decisions: dec, ids: IDS, roundOf }), /g1 grading incomplete/);
  write(tags[0]); const d = buildData({ out, g1, cueG1: cueRoot, decisions: dec, ids: IDS, roundOf });
  assert.equal(d.cue.g1.LOW.RH01, 'wrong', 'the tally reads derive() of the lines, not the label'); assert.equal(d.cue.g1.LOW.RE01, 'good');
  assert.deepEqual(d.rounds.LOW, [0, 1, 2, 3]); assert.equal(Object.keys(d.recs.LOW).length, 44); assert.equal(d.gradingComplete.g1, true);
  const t = tallyAll(d); assert.equal(t.labels.LOW.RH.label, 'CEILING');
  assert.equal(t.labels.LOW.RH.ceiling, true); assert.equal(t.labels.LOW.RH.Q, false);
  void ROUNDS;
});
