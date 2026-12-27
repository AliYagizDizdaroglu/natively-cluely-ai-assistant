import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { runTally, summary } from '../tally.mjs';
import { mkRosters, synth } from './synth.mjs';

test('tally.mjs reads the on-disk layout (out/, blind/KEY.json, grade/verdicts/, data/roster.json), writes tally.json, prints numbers only', () => {
  const R = mkRosters(), s = synth(R), root = fs.mkdtempSync(path.join(os.tmpdir(), 'bqt-'));
  for (const d of ['out', 'blind', 'data', 'grade/verdicts']) fs.mkdirSync(path.join(root, d), { recursive: true });
  for (const b of s.blocks) fs.writeFileSync(path.join(root, 'out', `${b.header.id}.json`), JSON.stringify(b));
  fs.writeFileSync(path.join(root, 'out', 'events.jsonl'), '');
  fs.writeFileSync(path.join(root, 'blind', 'KEY.json'), JSON.stringify(s.key)); fs.writeFileSync(path.join(root, 'data', 'roster.json'), JSON.stringify(R));
  for (const [t, v] of Object.entries(s.verdicts)) fs.writeFileSync(path.join(root, 'grade', 'verdicts', `${t}.json`), JSON.stringify(v));
  const t = runTally(root, { nboot: 200 });
  assert.equal(t.decision.verdict, 'SWITCH-WORTHY'); assert.ok(fs.existsSync(path.join(root, 'tally.json')));
  const txt = summary(t); assert.ok(txt.startsWith('VERDICT SWITCH-WORTHY')); assert.ok(!txt.includes('an answer'));
  fs.rmSync(path.join(root, 'grade', 'verdicts', Object.keys(s.verdicts)[0] + '.json'));
  assert.throws(() => runTally(root, { nboot: 50 }), /ungraded/);
});
