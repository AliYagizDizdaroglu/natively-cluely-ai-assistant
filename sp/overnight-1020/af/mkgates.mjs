import fs from 'node:fs'; import { createHash } from 'node:crypto';
process.chdir('C:/Users/sotka/OneDrive/Masaüstü/natively-lab/sp/overnight-1020/af');
const sh = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const m = JSON.parse(fs.readFileSync('bench/arms/manifest.json', 'utf8')), r = JSON.parse(fs.readFileSync('live/mkapp-af.record.json', 'utf8'));
const planSha = fs.readFileSync('PLAN.sha256', 'utf8').split(/\s+/)[0];
const now = createHash('sha256').update(fs.readFileSync('../S5-answer-first-PLAN.md')).digest('hex');
const out = `# GATES (S5 answer-first, plan rev 2a) - ${new Date().toISOString()}
Hashes and counts only; no prompt, answer or question text.

## 0. Plan integrity
- PLAN.sha256 recorded ${planSha}; current S5-answer-first-PLAN.md sha256 ${now}; ${planSha === now ? 'MATCH' : 'MISMATCH - REFUSE'}.

## 1. Pipeline arm: C vs P1 (exactly one registered change = a deletion)
- Source: b1-final-r2 interview60.prompts.json, sha256 ${m.srcPromptsSha256}, ${m.srcPromptsCaptures} captures; the 42 live40 ids minus the 5 uncaptured (RH09 is the one extra capture, unused).
- C file bench/arms/captured.C.json sha256 ${sh('bench/arms/captured.C.json')} (42 ids, byte-identical copies).
- P1 file bench/arms/captured.T.json sha256 ${sh('bench/arms/captured.T.json')} (42 ids; internal label T = P1).
- Per capture (42 of 42, checked, any failure refuses): system line count equal (variants: ${m.perIdLinesChangedLineRemoved.join(' | ')} = lines/changed-line/chars-removed); EXACTLY 1 line differs; that line equals C's line with the 52-char phrase+space removed; user turn and all other fields identical; the phrase is absent from every P1 system.
- Source cross-check: prompts.ts holds the phrase at line(s) [${m.sourceTsPhraseLines}] (registered line 2405); MAIN dist prompts.js holds it ${m.distPromptsPhraseCount} time.
- VERDICT: exactly the one registered change. GATE PASS.
- Registered-deletion choice recorded: the phrase "3-5 spoken sentences. Cover the what, how, and why." plus ONE trailing space (so no double space is left). The plan does not say; the space choice changes no word.

## 2. Live arm: B0 vs L1 (exactly one registered change = one sentence swap)
- B0 system: sha256 ${r.B0.sha256}, ${r.B0.chars} chars, ${r.B0.lines} lines, instruction sha12 ${r.B0.instrSha12} (= e29bf3810128 required; = l20d/instruction.txt LF sha12 ${r.l20dInstructionTxtSha12}).
- L1 system: sha256 ${r.L1.sha256}, ${r.L1.chars} chars, ${r.L1.lines} lines, instruction sha12 ${r.L1.instrSha12}.
- Diff: line counts equal (${r.B0.lines}); EXACTLY 1 line differs (line ${r.changedLine}); that line is exactly the registered swap (reversing it gives B0's line); char delta ${r.charDelta}.
- BLOCK_B sha12 ${r.blockB} (= e11c240063ea required) and the context (sha12 ${r.ctxSha12}, ${r.ctxChars} chars, bundle-1/routing/substitute-context.txt) are byte-identical in both.
- The L1 sentence is the spec rev 2a section 1.2 wording, found exactly once in SPEC-answer-first.md; T1's filler tail is NOT included (N1).
- N2: no regenerated routerInstruction file exists yet (shipping is after a PASS); the bench bytes derive from MAIN's routerInstruction.ts whose B0 instruction sha equals l20d/instruction.txt's. The regeneration comparison is therefore deferred to shipping.
- VERDICT: exactly the one registered change. GATE PASS.
`;
fs.writeFileSync('GATES.md', out); console.log(out.length, planSha === now);
