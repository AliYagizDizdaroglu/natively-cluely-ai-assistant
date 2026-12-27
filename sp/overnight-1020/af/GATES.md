# GATES (S5 answer-first, plan rev 2a) - 2026-10-20T14:25:57.046Z
Hashes and counts only; no prompt, answer or question text.

## 0. Plan integrity
- PLAN.sha256 recorded 5e149d73c30b1f8cc32e4fdfe723dab326b7de3897f747546f131608cbad79ac; current S5-answer-first-PLAN.md sha256 5e149d73c30b1f8cc32e4fdfe723dab326b7de3897f747546f131608cbad79ac; MATCH.

## 1. Pipeline arm: C vs P1 (exactly one registered change = a deletion)
- Source: b1-final-r2 interview60.prompts.json, sha256 60fa19743b5af5bd1674edaf5954b2c8497cf9811d730b2d2a65f206ef7b4b03, 43 captures; the 42 live40 ids minus the 5 uncaptured (RH09 is the one extra capture, unused).
- C file bench/arms/captured.C.json sha256 8f587aa7addd4257e93451d29861d6d0bef57f76a33a312c02bf115402fa8f2d (42 ids, byte-identical copies).
- P1 file bench/arms/captured.T.json sha256 910832189ca14e3122ac2ba18e0ba8d13d131b734f794dc7bd6ff696341312d6 (42 ids; internal label T = P1).
- Per capture (42 of 42, checked, any failure refuses): system line count equal (variants: 191/92/52 | 180/92/52 = lines/changed-line/chars-removed); EXACTLY 1 line differs; that line equals C's line with the 52-char phrase+space removed; user turn and all other fields identical; the phrase is absent from every P1 system.
- Source cross-check: prompts.ts holds the phrase at line(s) [2405] (registered line 2405); MAIN dist prompts.js holds it 1 time.
- VERDICT: exactly the one registered change. GATE PASS.
- Registered-deletion choice recorded: the phrase "3-5 spoken sentences. Cover the what, how, and why." plus ONE trailing space (so no double space is left). The plan does not say; the space choice changes no word.

## 2. Live arm: B0 vs L1 (exactly one registered change = one sentence swap)
- B0 system: sha256 a4fa029cb80ea3ada0290c445a7001e421c452d8f5e2b99697eac87274150295, 2229 chars, 20 lines, instruction sha12 e29bf3810128 (= e29bf3810128 required; = l20d/instruction.txt LF sha12 e29bf3810128).
- L1 system: sha256 50bc75ba3718aef8f3a103bb8df843d990a7cfc2444a1004565f798aabe30c72, 2369 chars, 20 lines, instruction sha12 b0b949b701ae.
- Diff: line counts equal (20); EXACTLY 1 line differs (line 5); that line is exactly the registered swap (reversing it gives B0's line); char delta 140.
- BLOCK_B sha12 e11c240063ea (= e11c240063ea required) and the context (sha12 a9c0caf8ada9, 291 chars, bundle-1/routing/substitute-context.txt) are byte-identical in both.
- The L1 sentence is the spec rev 2a section 1.2 wording, found exactly once in SPEC-answer-first.md; T1's filler tail is NOT included (N1).
- N2: no regenerated routerInstruction file exists yet (shipping is after a PASS); the bench bytes derive from MAIN's routerInstruction.ts whose B0 instruction sha equals l20d/instruction.txt's. The regeneration comparison is therefore deferred to shipping.
- VERDICT: exactly the one registered change. GATE PASS.
