// Known answers for a8-slots.mjs: slots.json is built from the OUTPUTS of the three existing grader-check tools (h40d-grader-models.mjs,
// check-grader-memory.mjs, audit-graders.mjs), per slot attempt (review I5); each attempt's verdicts file is sha-bound (N2); the manifest is
// cross-checked against the grader launcher's launch log (N3). Line CONTENT comes from REAL outputs under followup-turn/R and flight-eq/grading
// (good and bad: a real LOADED memory line, a real FLAGGED audit line); the tool's tag at the head of each line is renamed to the attempt's
// A8 tag (a8bNN-gX), as a real A8 run would have launched them under that tag. The "wrong model" line has no real instance: it is synthetic,
// in the exact shape h40d-grader-models.mjs l. 164 prints.
//   node a8-slots.cal.mjs > a8-slots.cal.txt
import fs from 'node:fs';
import path from 'node:path';
import { makeChecker } from './a8-cal-util.mjs';
import { A8, E, FT_R, GRADER_MODEL, sha } from './a8-common.mjs';
const S = await import(process.env.A8_SLOTS ?? './a8-slots.mjs');
const c = makeChecker('a8-slots known answers');
const GOOD_MEM = `${FT_R}/blind/graders.memory.out.txt`, BAD_MEM = `${FT_R}/check-grader-memory.out.txt`;
const GOOD_AUD = `${E}/grading/blind-audit.out.txt`, BAD_AUD = `${FT_R}/audit-graders.out.txt`;
const GOOD_MOD = `${FT_R}/blind/graders.models.out.txt`;
const tmp = path.join(A8, 'cal-tmp-slots'); fs.rmSync(tmp, { recursive: true, force: true }); fs.mkdirSync(tmp, { recursive: true });
const BAD_MOD = path.join(tmp, 'wrong-model.out.txt');
fs.writeFileSync(BAD_MOD, 'blind-1.g1: {"claude-opus-5":8} NOT PINNED  (found by top-level session file: x/top-level/x.jsonl)\n');
const rd = (f) => fs.readFileSync(f, 'utf8');

// ---- the three parsers ----
c.ok('models: a real PINNED line -> claude-opus-5-5, pinned', (() => { const m = S.parseModels(rd(GOOD_MOD), 'blind-1.g1'); return m && m.model === GRADER_MODEL && m.pinned; })());
c.ok('models: a NOT PINNED line (shape of h40d-grader-models l. 164) -> not pinned, model named', (() => { const m = S.parseModels(rd(BAD_MOD), 'blind-1.g1'); return m && !m.pinned && m.model === 'claude-opus-5'; })());
c.ok('models: a mixed-model line is not pinned', (() => { const m = S.parseModels('t: {"claude-opus-5-5":3,"claude-opus-5":1} NOT PINNED  (x)', 't'); return m && !m.pinned; })());
c.ok('models: a line that says PINNED but names another model, or two models, is still not pinned (the tool does not trust the word alone)', (() => { const a = S.parseModels('t: {"claude-opus-5":3} PINNED  (x)', 't'), b = S.parseModels('t: {"claude-opus-5-5":3,"claude-opus-5":1} PINNED  (x)', 't'); return a && b && !a.pinned && !b.pinned; })());
c.ok('models: a tag that is not in the output -> null (never "valid by absence")', S.parseModels(rd(GOOD_MOD), 'blind-99.g9') === null);
c.ok('memory: a real ABSENT line -> ABSENT', S.parseMemory(rd(GOOD_MEM), 'blind-1.g1') === 'ABSENT');
c.ok('memory: a REAL LOADED line (the s50l alias probe, projectMemory=32) -> LOADED', S.parseMemory(rd(BAD_MEM), 'probe') === 'LOADED');
c.ok('memory: unknown tag -> null', S.parseMemory(rd(GOOD_MEM), 'nope') === null);
c.ok('audit: a real clean line with dispatch=match -> clean', S.parseAudit(rd(GOOD_AUD), 'blind-1.g1').clean === true);
c.ok('audit: a REAL FLAGGED line (Bash call) -> not clean', S.parseAudit(rd(BAD_AUD), 'blind-1.g1').clean === false);
c.ok('audit: a clean line without dispatch=match is not clean', S.parseAudit('x.g1 (a): 4 tool inputs [Readx3]; clean; bash=[]; dispatch=MISMATCH', 'x.g1').clean === false);
c.ok('audit: unknown tag -> null', S.parseAudit(rd(GOOD_AUD), 'nope') === null);

// ---- attempts, built like a real A8 grading would leave them ----
const line = (f, tag) => rd(f).split('\n').find((l) => l.startsWith(`${tag}: `) || l.startsWith(`${tag} (`));
const KINDS = { good: [GOOD_MOD, 'blind-1.g1', GOOD_MEM, 'blind-1.g1', GOOD_AUD, 'blind-1.g1'], badMem: [GOOD_MOD, 'blind-1.g1', BAD_MEM, 'probe', GOOD_AUD, 'blind-1.g1'], badAud: [GOOD_MOD, 'blind-1.g1', GOOD_MEM, 'blind-1.g1', BAD_AUD, 'blind-1.g1'], badMod: [BAD_MOD, 'blind-1.g1', GOOD_MEM, 'blind-1.g1', GOOD_AUD, 'blind-1.g1'] };
const launches = [];
const mk = (file, grader, attempt, kind, over = {}) => {
    const tag = S.slotTag(file, grader), k = KINDS[kind], d = path.join(tmp, `${tag}-a${attempt}`); fs.mkdirSync(d, { recursive: true });
    const w = (name, src, old) => { const l = line(src, old); fs.writeFileSync(path.join(d, name), tag + l.slice(old.length) + '\n'); return { file: path.join(d, name), tag }; };
    const v = path.join(d, 'verdicts.json'); fs.writeFileSync(v, JSON.stringify({ kind, tag, attempt }));
    launches.push({ slot: tag, attempt, exit: 0, model: GRADER_MODEL });
    return { file, grader, attempt, slot: tag, models: w('models.out.txt', k[0], k[1]), memory: w('memory.out.txt', k[2], k[3]), audit: w('audit.out.txt', k[4], k[5]), verdicts: v, ...over };
};
const manifest = [
    mk('blind-01', 'g1', 1, 'good'),
    mk('blind-02', 'g1', 1, 'badMem'), mk('blind-02', 'g1', 2, 'good'),
    mk('blind-03', 'g1', 1, 'good'), mk('blind-03', 'g1', 2, 'badAud'),
    mk('blind-04', 'g1', 1, 'badMem'), mk('blind-04', 'g1', 2, 'badAud'), mk('blind-04', 'g1', 3, 'badMod'),
    mk('blind-07', 'g1', 1, 'good'), mk('blind-07', 'g1', 2, 'good'),
    mk('blind-05', 'g1', 1, 'badMod'),
];
const logOK = launches.slice();   // the launches of exactly the manifest above (later cases add attempts of their own)
const out = S.buildSlots(manifest);
const slot = (f) => out.slots.find((s) => s.file === f && s.grader === 'g1');
c.ok('a valid first attempt -> model claude-opus-5-5, memory ABSENT, audit clean, attempt 1, not exhausted', (() => { const s = slot('blind-01'); return s.model === GRADER_MODEL && s.memory === 'ABSENT' && s.audit === 'clean' && s.attempt === 1 && !s.exhausted; })());
c.ok('LOADED then re-graded clean: the latest valid attempt (2) is used', (() => { const s = slot('blind-02'); return s.attempt === 2 && s.memory === 'ABSENT' && s.attempts === 2 && !s.exhausted; })());
c.ok('valid then a worse replacement: attempt 1 (the latest VALID one) stands', (() => { const s = slot('blind-03'); return s.attempt === 1 && s.audit === 'clean'; })());
c.ok('two valid attempts: the latest valid attempt (2) is used', slot('blind-07').attempt === 2 && slot('blind-07').attempts === 2);
c.ok('KNOWN-BAD: 3 invalid attempts (real LOADED, real FLAGGED, wrong model) -> exhausted, attempts 3, the reasons named', (() => { const s = slot('blind-04'); return s.exhausted === true && s.attempts === 3 && s.attempt === null && s.invalidReasons.length === 3 && /memory/i.test(s.invalidReasons[0]) && /audit/i.test(s.invalidReasons[1]) && /model/i.test(s.invalidReasons[2]); })());
c.ok('one invalid attempt: invalid but not exhausted (two replacements remain)', (() => { const s = slot('blind-05'); return s.exhausted === false && s.attempts === 1 && s.attempt === null && /model/i.test(s.invalidReasons[0]); })());
c.ok('an attempt whose tag is missing from a tool output is invalid ("not found"), never valid by absence', (() => { const a = mk('blind-06', 'g2', 1, 'good'); a.models = { ...a.models, tag: 'nope' }; const o = S.buildSlots([a]); return o.slots[0].attempt === null && /not found/.test(o.slots[0].invalidReasons[0]); })());
c.ok('the same output feeds a8-decide: checkSlots on the built slots names exactly the invalid ones', await (async () => { const D = await import('./a8-decide.mjs'); const bad = D.checkSlots(out.slots.map((s) => ({ ...s, verdicts: true })), ['blind-01', 'blind-02', 'blind-03', 'blind-04', 'blind-05']).filter((x) => !/g2/.test(x)); return bad.some((x) => /blind-04\.g1.*exhausted/.test(x)) && bad.some((x) => /blind-05\.g1/.test(x)) && !bad.some((x) => /blind-0[123]\.g1/.test(x)); })());

// ---- N2: each valid attempt's verdicts file is sha-bound ----
c.ok('N2 the chosen attempt\'s verdicts file sha256 is stored in the slot (blind-02 -> attempt 2\'s file, not attempt 1\'s)', (() => { const s = slot('blind-02'); const a2 = manifest.find((a) => a.file === 'blind-02' && a.attempt === 2), a1 = manifest.find((a) => a.file === 'blind-02' && a.attempt === 1); return s.verdictsSha === sha(fs.readFileSync(a2.verdicts)) && s.verdictsSha !== sha(fs.readFileSync(a1.verdicts)); })());
c.ok('N2 an invalid slot carries no verdictsSha', slot('blind-04').verdictsSha === null && slot('blind-05').verdictsSha === null);
c.ok('N2 an attempt with no verdicts path, or a path that does not exist, is invalid ("verdicts")', (() => { const a = mk('blind-08', 'g1', 1, 'good'); const b = mk('blind-09', 'g1', 1, 'good'); delete a.verdicts; b.verdicts = path.join(tmp, 'nope.json'); const o = S.buildSlots([a, b]); return o.slots.every((s) => s.attempt === null && /verdicts/i.test(s.invalidReasons[0])); })());

// ---- N3: the manifest against the grader launcher's launch log (launches.arms.jsonl) ----
const lg = (list) => list.map((x) => ({ ...x }));
c.ok('N3 slotTag: blind-NN / gX -> a8bNN-gX (PAIRS mode refuses blind-N.gX style tags)', S.slotTag('blind-07', 'g2') === 'a8b07-g2');
c.ok('N3 a manifest and a launch log that agree: no problem', S.crossCheck(manifest, lg(logOK)).length === 0, S.crossCheck(manifest, lg(logOK)).join(' | '));
c.ok('N3 a logged attempt missing from the manifest (an invalid attempt left out) is named', (() => { const m = manifest.filter((a) => !(a.file === 'blind-04' && a.attempt === 2)); const p = S.crossCheck(m, lg(logOK)); return p.length === 1 && /a8b04-g1/.test(p[0]) && /attempt 2/.test(p[0]) && /manifest/i.test(p[0]); })());
c.ok('N3 a manifest attempt that was never launched (no log line) is named', (() => { const p = S.crossCheck(manifest, lg(logOK).filter((x) => !(x.slot === 'a8b01-g1'))); return p.length === 1 && /a8b01-g1/.test(p[0]) && /never launched|no launch/i.test(p[0]); })());
c.ok('N3 the three tool tags of one attempt must be one tag: a memory line read from another slot is named', (() => { const m = manifest.map((a) => (a.file === 'blind-01' ? { ...a, memory: { ...a.memory, tag: 'a8b02-g1' } } : a)); const p = S.crossCheck(m, lg(logOK)); return p.length === 1 && /blind-01/.test(p[0]) && /one tag/.test(p[0]); })());
c.ok('N3 the attempt\'s slot tag must be the one its file/grader derive (blind-01.g1 labelled a8b02-g1) is named', (() => { const m = manifest.map((a) => (a.file === 'blind-01' ? { ...a, slot: 'a8b02-g1', models: { ...a.models, tag: 'a8b02-g1' }, memory: { ...a.memory, tag: 'a8b02-g1' }, audit: { ...a.audit, tag: 'a8b02-g1' } } : a)); return S.crossCheck(m, lg(logOK)).some((x) => /blind-01/.test(x) && /derive|a8b01-g1/.test(x)); })());
c.ok('N3 a logged a8b attempt of a slot with NO manifest entries at all (a whole slot left out) is named', (() => { const p = S.crossCheck(manifest, [...lg(logOK), { slot: 'a8b11-g2', attempt: 1, exit: 0 }]); return p.length === 1 && /a8b11-g2/.test(p[0]); })());
c.ok('N3 log lines of other slots (pilot, arm files) are ignored', S.crossCheck(manifest, [...lg(logOK), { slot: 'pilot', attempt: 1 }, { slot: 'captured-high', attempt: 1 }]).length === 0);
c.ok('N3 attempt numbers of a slot must be 1..n in the manifest as well as in the log (a gap is named)', (() => { const m = manifest.filter((a) => !(a.file === 'blind-02' && a.attempt === 1)); const l = lg(logOK).filter((x) => !(x.slot === 'a8b02-g1' && x.attempt === 1)); return S.crossCheck(m, l).some((x) => /a8b02-g1/.test(x) && /1\.\.n|gap|contiguous/.test(x)); })());
const fin = c.done();
process.exit(fin.fail ? 1 : 0);
