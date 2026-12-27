// Fix round 1, group D: B6 (cue grading path), S7 (frozen grader prompt), S8 (usage gate, ACTIVE-WORK), export nits.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { exportBatch, itemsOf, bestCap } from '../export.mjs';
import { gradeAll, buildArgs, buildCueArgs, cueOk } from '../grade/run-graders.mjs';
import { deriveCue, dispatchText, CUE_DISPATCH } from '../lib/cue-score.mjs';
import { usageGate, markActive, clearActive } from '../lib/usage-gate.mjs';
import { buildData } from '../tally.mjs';
import { tallyAll } from '../lib/tally-core.mjs';
import { ledgerAppend } from '../lib/schedule.mjs';
import { GRADER_PROMPT, CUE_RUBRIC } from '../config.mjs';
import { IDS, roundOf, mk, L } from './synth.mjs';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'qtd-'));
const ARMS = ['OFF-a', 'OFF-b', 'LOW'], CUE = ['RE01', 'RH01', 'RH02', 'EF01'], Q = Object.fromEntries([...IDS.RE, ...IDS.RH, ...IDS.EF].map((i) => [i, `synthetic question ${i}`]));
const GOOD = (n) => ({ lines: Array.from({ length: n }, () => ({ R: 2, C: 2, G: 2 })), V: 2, K: 2, D: 'yes', label: 'good', note: 'n' });
const recs = () => Object.fromEntries(ARMS.map((a) => [a, Object.fromEntries(CUE.map((id) => [id, { cuePresent: true, cues: ['one cue', 'two cue'], spoken: `answer ${id}`, round: 0 }]))]));
const spawnFake = (mutate = (v) => v) => async (exe, args) => {
  const prompt = args[args.indexOf('-p') + 1], pairs = /Pairs file \(read it\): (\S+)/.exec(prompt)[1], verd = /Verdicts file \(write it\): (\S+)/.exec(prompt)[1];
  const items = JSON.parse(fs.readFileSync(pairs, 'utf8')).items; fs.writeFileSync(verd, JSON.stringify(mutate(Object.fromEntries(items.map((i) => [i.key, GOOD(i.cues.length)])))));
  return { status: 0, stdout: JSON.stringify({ modelUsage: { 'claude-opus-5-5': { outputTokens: 5 } } }), stderr: '' };
};
function cueRoot() { const root = tmp(); const { items } = itemsOf(recs(), ARMS, { cue: CUE }); exportBatch({ root, kind: 'cues', items, questions: Q, seed: 1, orderSeed: 2, minFiles: 3 }); return root; }

test('B6: the cue export is the kit shape {key, question, cues, answer}; the KEY names the arm, grade/ never does; one copy of each id per file', () => {
  const root = cueRoot(), ex = path.join(root, 'grade', 'export'), files = fs.readdirSync(ex).filter((f) => /pairs/.test(f)); assert.equal(files.length, 3);
  for (const f of files) { const j = JSON.parse(fs.readFileSync(path.join(ex, f), 'utf8')); assert.deepEqual(Object.keys(j.items[0]).sort(), ['answer', 'cues', 'key', 'question']); assert.equal(new Set(j.items.map((i) => i.key)).size, j.items.length); assert.ok(j.items[0].answer.startsWith('answer ')); assert.ok(!/OFF-|LOW/.test(JSON.stringify(j))); }
  assert.ok(Object.values(JSON.parse(fs.readFileSync(path.join(root, 'blind', 'KEY.json'), 'utf8'))).every((m) => Object.values(m).every((v) => ARMS.includes(v.arm))));
});
test('B6: gradeAll kind cues grades every file with the cue dispatch (pins, three substitutions); a verdict the kit validator rejects is regraded once, then FAILED', async () => {
  const root = cueRoot(), seen = [];
  const r = await gradeAll({ root, kind: 'cues', usageOk: async () => ({ ok: true }), spawn: async (e, a) => { seen.push(a); return spawnFake()(e, a); }, sleep: async () => {}, log: () => {} }); assert.equal(r.status, 'DONE'); assert.equal(seen.length, 3);
  const a = seen[0], p = a[a.indexOf('-p') + 1]; assert.ok(a.includes('claude-opus-5-5') && a.includes('--setting-sources') && a.includes('project,local')); assert.ok(p.includes(CUE_RUBRIC.replace(/\//g, '\\')) && !/\{\{/.test(p));
  const root2 = cueRoot(); let n = 0; const bad = await gradeAll({ root: root2, kind: 'cues', usageOk: async () => ({ ok: true }), spawn: spawnFake((v) => { n++; const k = Object.keys(v)[0]; v[k].lines.pop(); return v; }), sleep: async () => {}, log: () => {} }); assert.equal(bad.status, 'INCOMPLETE'); assert.ok(n >= 2, 'regraded once');
});
test('B6: the tally scores cues with the kit derive() of the line scores, NOT the grader label', () => {
  assert.equal(deriveCue({ ...GOOD(2), lines: [{ R: 2, C: 0, G: 2 }, { R: 2, C: 2, G: 2 }] }), 'wrong', 'label says good, a line C=0 makes it wrong'); assert.equal(deriveCue(GOOD(2)), 'good');
  const root = cueRoot(), ver = path.join(root, 'grade', 'verdicts'); fs.mkdirSync(ver, { recursive: true });
  for (const [tag, m] of Object.entries(JSON.parse(fs.readFileSync(path.join(root, 'blind', 'KEY.json'), 'utf8')))) fs.writeFileSync(path.join(ver, `${tag}.json`), JSON.stringify(Object.fromEntries(Object.keys(m).map((id) => [id, { ...GOOD(2), lines: [{ R: 2, C: 0, G: 2 }, { R: 2, C: 2, G: 2 }] }]))));
  const { loadVerdicts } = awaitImport; const v = loadVerdicts(root, deriveCue); assert.equal(v.complete, true); assert.equal(v.grades.LOW.RH01, 'wrong');
});
let awaitImport; test.before(async () => { awaitImport = await import('../lib/tally-load.mjs'); });
test('B6: no --cue-g1 refuses (or, with allow-partial, every label is INCONCLUSIVE "cue grading incomplete"); cue-wrong is never silently 0', () => {
  const out = tmp(), g1 = tmp(); const all = [...IDS.RE, ...IDS.RH, ...IDS.EF];
  for (let r = 0; r < 4; r++) for (const a of ARMS) { ledgerAppend(out, { kind: 'block-start', round: r, arm: a, attempt: 1 }); ledgerAppend(out, { kind: 'block-end', round: r, arm: a, attempt: 1, status: 'ok' }); }
  const items = []; for (const a of ARMS) { fs.mkdirSync(path.join(out, 'records', a), { recursive: true }); for (const id of all) { fs.writeFileSync(path.join(out, 'records', a, `${id}.a1.json`), JSON.stringify({ round: roundOf[id], status: 'ok', hole: null, fw: 1000, tAny: 300, tContent: 600, spoken: 's', leak: { deciding: false }, firstAttempt: { status: 'ok' } })); items.push({ arm: a, id, round: roundOf[id], spoken: 's' }); } }
  exportBatch({ root: g1, items, questions: Q, seed: 1, orderSeed: 2, minFiles: 3 }); const ver = path.join(g1, 'grade', 'verdicts'); fs.mkdirSync(ver, { recursive: true });
  for (const [tag, m] of Object.entries(JSON.parse(fs.readFileSync(path.join(g1, 'blind', 'KEY.json'), 'utf8')))) fs.writeFileSync(path.join(ver, `${tag}.json`), JSON.stringify(Object.fromEntries(Object.keys(m).map((id) => [id, { correctness: 2, on_topic: 2, delivery: 2 }]))));
  const args = { out, g1, decisions: { keptArms: ARMS }, ids: IDS, roundOf }; assert.throws(() => buildData(args), /--cue-g1 is required/);
  const d = buildData({ ...args, allowPartial: true }); assert.equal(d.gradingComplete.cue, false); const t = tallyAll(d); assert.equal(t.labels.LOW.RH.label, 'INCONCLUSIVE'); assert.ok(t.labels.LOW.RH.why.includes('cue grading incomplete'));
});
test('S7: the answer grader reads the FROZEN hashed prompt (wt-integrate), not MAIN\'s', () => {
  const a = buildArgs({ tag: 't', exportDir: 'E', verdictsDir: 'V' }), p = a[a.indexOf('-p') + 1]; assert.ok(p.includes(GRADER_PROMPT.replace(/\//g, '\\')), 'the prompt names the config path'); assert.ok(a.some((x) => x.startsWith('Read(') && x.includes('wt-integrate')));
});
test('S8: the usage gate fails closed (missing, stale, over 85); gradeAll launches nothing while it is closed and waits on the ladder; ACTIVE-WORK exists only while grading is open', async () => {
  const d = tmp(), f = path.join(d, 'u.json'), now = () => Date.parse('2026-12-15T12:00:00Z');
  assert.equal(usageGate({ file: f, now }).ok, false); fs.writeFileSync(f, JSON.stringify({ pct: 40, at: '2026-12-15T11:55:00Z' })); assert.equal(usageGate({ file: f, now }).ok, true);
  fs.writeFileSync(f, JSON.stringify({ pct: 90, at: '2026-12-15T11:59:00Z' })); assert.equal(usageGate({ file: f, now }).ok, false); fs.writeFileSync(f, JSON.stringify({ pct: 10, at: '2026-12-15T09:00:00Z' })); assert.match(usageGate({ file: f, now }).why, /old/);
  const root = cueRoot(), active = path.join(tmp(), 'ACTIVE-WORK.json'); let open = 0, launches = 0, seenActive = false; const waits = [];
  const r = await gradeAll({ root, kind: 'cues', activeFile: active, usageOk: async () => (open++ < 2 ? { ok: false, why: 'hot' } : { ok: true }), spawn: async (e, a) => { launches++; seenActive = fs.existsSync(active); return spawnFake()(e, a); }, sleep: async (ms) => { waits.push(ms); }, log: () => {} });
  assert.equal(r.status, 'DONE'); assert.deepEqual(waits, [15 * 60000, 30 * 60000]); assert.equal(launches, 3); assert.equal(seenActive, true); assert.equal(fs.existsSync(active), false);
  let spawned = 0; const stuck = await gradeAll({ root: cueRoot(), kind: 'cues', usageOk: async () => ({ ok: false, why: 'hot' }), spawn: async () => { spawned++; return { status: 0, stdout: '{}', stderr: '' }; }, sleep: async () => {}, log: () => {} }); assert.equal(spawned, 0, 'nothing launched while the gate is closed'); assert.notEqual(stuck.status, 'DONE');
  markActive(active, { cwd: 'x', ledger: 'y' }); assert.equal(fs.existsSync(active), true); clearActive(active); assert.equal(fs.existsSync(active), false);
});
test('nits: dispatch placeholders must all be substituted; best cap falls back to the smallest KEPT cap, or null when every cap was dropped', () => {
  assert.throws(() => dispatchText('----- dispatch text\n{{RUBRIC}} {{OTHER}}', { rubric: 'r', pairs: 'p', verdicts: 'v' }), /unsubstituted/); assert.match(dispatchText(fs.readFileSync(CUE_DISPATCH, 'utf8'), { rubric: 'R1', pairs: 'P1', verdicts: 'V1' }), /R1[\s\S]*P1[\s\S]*V1/);
  const sp = (fw) => ({ RH: L(18), RE: L(20), EF: L(6), speedByClass: { RH: { fw } } }), slow = mk({ 'OFF-a': sp(1000), 'OFF-b': sp(1000), 'CAP-192': sp(9000), 'CAP-512': sp(9000) });
  assert.deepEqual(bestCap(slow, ['CAP-192', 'CAP-512']), { arm: 'CAP-192', passes: false }); assert.deepEqual(bestCap(slow, []), { arm: null, passes: false });
});
void cueOk;
