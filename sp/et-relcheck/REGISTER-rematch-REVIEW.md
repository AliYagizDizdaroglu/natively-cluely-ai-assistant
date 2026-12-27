# REVIEW: REGISTER-rematch.md rev 1 (sha256 26767439491e8ea0bb5a21993c1e32e8d10b22e3c8bd33df0a74f90d9c5e78e3, verified)

Verdict: READY WITH FIXES (F1-F6 before the build; F7-F11 are wording/report lines).
Read: REGISTER-rematch, REGISTER-6paths rev 2a, RESULT-6paths, grade6p\TOOLING.report; r2 flight verbal-diag.log
(Router lines only), timeline. No model calls, no .env, no question/answer text read.

## Checked and holding
- REAL invalid claim: in-window, superseded dropped, last line per turn = 47 turns: easy-answer 18 (all shown=live),
  hard 16 (shown=pipeline), invalid 13 = 10 late + 3 no-router-turn, all shown=pipeline. Matches the registration.
- EF02, EF07 under REAL: both route=hard -> n/a -> excluded. So REAL common set = ORACLE common set (ALL 45, FU 14).
- Decision rule (a)(b)(c) is mechanically computable per rep from integer counts on a fixed set; A/A' identical across reps.

## Findings (with fix lines)

F1 (fairness, major) P6's EASY slot = bare-rK (harness prompt, run 2026-10-16) while P3app = app prompt, run later.
On the 18 REAL easy-answer items the two paths then differ by prompt + day + grading batch, not by routing, so the
rule partly measures "app prompt vs harness prompt" and charges it to the path. Fix line:
"Decisive P6-REAL: easy-answer slot = app-rK (same run as P3app); hard and invalid slot = A/A'. P6 with bare-rK EASY
slot is reported beside as the 6-path continuity row, not decisive." Consequence: P3app and P6 are identical on the
easy-answer items, so the rule compares only the 27 routed items (16 hard + 13 invalid - EF02/EF07), paired. State it.

F2 (batch drift, major) P3app verdicts come from the new batch; P6's A' follow-ups (14) come from grade6p and are
NOT anchored (anchors = A mains only), yet rule (c) is entirely P3app-new vs A'-old. Fix line: "A' 14 follow-ups
join the batch (139 answers, 5 files of <= 28); the decision uses NEW-batch verdicts for A (31) and A' (14);
grade4s/grade6p verdicts are the anchors (drift gate unchanged, now over 45 anchors: > 4 of 45 joint-class
changes = INCONCLUSIVE)." With F1 every decisive verdict is then same-batch.

F3 (what "today's path" is) The r2 flight's Router lines read ear=3.1 on 694 lines (ear=2.5 on 35);
natively_debug.log names gemini-3.1-flash-live-preview once and gemini-3.8-live 4 times. The shown=live easy answers
in that flight may not be 3.8. Fix line: "Today's path = <model> ear (verified from the flight's config at 999b5152);
P6's Live slot uses 3.8 and is a proxy of today's path if the ear was 3.1" -> add to Limits, or state the model.

F4 (app prompt unspecified; spike layout) appprompt\ and run-app.mjs do not exist yet; the registration pins them
only by sha at build time. Fix lines: "The app prompt = <MAIN commit>, <file:function> (the ANSWER prompt / the
Live router-ear prompt: say which), Context toggle state, profile/knowledge block, answer word ceiling, as listed
in the build record. run-app.mjs = run.mjs + SYSTEM swap only: the build records `diff run.mjs run-app.mjs` and
refuses any hunk outside the system-instruction block. app-r1/app-r2 systemSha12 must be equal (grade6p F2 rule)."
Layout: "run-app output must have run.mjs's schema; analyze.mjs and lib6p liveRowsAll are used unchanged; if the
spike changed layout (fields, per-chain sessions, chain delivery, injected history instead of in-session chain),
STOP and amend before the build -- tooling is not adapted silently."

F5 (markers in Live text) If the app prompt carries router/hedge conventions (`__MORE__`, route tokens, holding
lines), P3app text may contain them (cf. router40: garbled "hard" tokens). Fix line: "P3app text goes through the
4-source normaliser unchanged; marker-only or holding-only turns = `(no answer)`; the build counts and lists by id
any answer containing a marker string from the app prompt."

F6 (denominator of failures) State: "An app-rK item with error / nonanswer / silent is graded as `(no answer)` and
STAYS in the decision denominators (never excluded); an abnormal-close chain takes the one retry; unplayed = refuse."

F7 Rule margins: the -2 margins sit inside the stated noise, so the rule is a non-inferiority rule that favours the
candidate. Add the rationale (P3app's gain is latency/simplicity) and the consequence: "CANDIDATE = next step is an
in-app flight, not a switch." Add: ties count as pass; pooled never decides.

F8 Latency is not in the rule; say so explicitly. Add to report 2: P3app Live start/end on the 13 REAL-invalid ids
(10 were `late` in the app) and on the 16 hard ids, separately.

F9 A on mains = bare question to 3.5-lite; the app's pipeline answers from its captured prompt (A' exists for mains in
the same file). Add to Limits: "P6 HARD mains use A (bare question), not the app's captured prompt."

F10 Drift gate outcome: state what follows INCONCLUSIVE (one re-grade of the whole batch allowed / stop).

F11 Minor: my unfiltered count of in-window Router lines with q_at was 95 (vs 48 in the 6-path build); the last-line
rule still gives 47 turns. Tooling should print the raw in-window count it uses so the two are reconciled.

Not checked: run-app.mjs / appprompt\ (absent), MAIN routerArbiter.ts source, 3.8 vs 3.1 ear config at 999b5152.

## Re-check rev 2 (sha256 1c84221fe3e1d7a472792ed16d4ff2767dcd610835259297a01565563e6c0c67, verified; rev 1 sha cited matches)

- F1 CLOSED: decisive EASY slot = app-rK; bare-rK = -cont rows; 18 easy items identical, 27 routed items paired, stated.
- F2 CLOSED: 94 + 31 + 14 = 139, 5 files of <= 28 (cap 140); decisive verdicts all new-batch; gate > 4/45.
- F3 CLOSED (as written): ear 3.1 vs answerer 3.8 separated with file:line + log-line evidence; I did not re-open those sources.
- F4 CLOSED with residual R1: source, diff rule, systemSha12 equality, layout STOP all present.
- F5 CLOSED. F6 CLOSED. F7 CLOSED (non-inferiority, ties pass, pooled never decides, CANDIDATE = in-app flight).
- F8 CLOSED (13 invalid + 16 hard latency, separately). F9 CLOSED (Limits). F10 CLOSED (one re-grade, new seed; second failure = stop).
- F11 CLOSED (raw in-window count + last-line count printed; refuse if any invalid not shown=pipeline).

New in rev 2, checked:
- Mechanical: run gate (>120 s, 47 played), sha12 equality check, drift gate, re-grade trigger, excluded-id list: all integer/sha tests.
- Not mechanical but not decisive: "equal sha12 = close proxy" is interpretation only; it changes no verdict. OK.
- Tilt: none found beyond the acknowledged -2 margins (favour the candidate, F7). Re-grade fires on drift regardless of direction. OK.
- R1 (residual, not blocking): the prompt choice "ANSWER prompt or Live router-session instruction: say which" is still open.
  The aim and F3 evidence point to the router-session instruction (flight sha12 e29bf3810128). Fix it in the build record
  BEFORE app-r1 is run (never after any app-r output exists); a choice made after seeing output = VOID.

Verdict: READY (R1 pinned at build, before the first app run).

## Re-check rev 3 (sha256 1baaabf2de27f1b33fb5c077930133bf7b5f2ee6ae5163fbee13544bf266b29f, verified; cites rev 2 sha 1c84221f...6c0c67 = reviewed rev 2)

Read: REGISTER-rematch rev 3, grade-rm\TOOLING.report.md, grade-rm\*.mjs (grep only), answerprompt\sha.txt/batch.sh/spike.sh,
`diff run.mjs run-app.mjs`, file shas/mtimes, runs\ listing. No model calls, no .env, no prompt/answer text.

Holding:
- Every app-rK in paths/P6/grading/denominators reads ans-rK; "P3app" kept as a label only. Decision rule (a)(b)(c), -2
  margins, ties, both reps, pooled-never-decides, ALL 45 / FU 14, EF02/EF07 exclusion, 139 = 94+31+14, 5 files <= 28, seed,
  drift gate > 4/45 + one re-grade: unchanged from rev 2.
- Pinnable: answer-system.txt sha256 4d93c8d6...62a8b equals answerprompt\sha.txt; run-app.mjs 4359bb7e...88ee (mtime 01:59,
  before the prompt); diff = line 68 only (system-file swap), inside the block rule. Prompt file 02:23:35 precedes the first
  ans output (ans-spike 02:25:03): choice made before output (R1 spirit holds). No ans-r1/ans-r2 exist yet.
- Tilt: Live now gets the same system part (profile/style/knowledge) 3.5 HIGH got = fair by design. Per-item transcript:
  sha.txt says one system string is shared by 22 distinct items, so it cannot carry a per-item question/transcript (claim
  read from sha.txt, not re-verified: see G2).
- ROUTERPROMPT runs renamed and VOID (runs\app-r1.ROUTERPROMPT.*, ROUTERPROMPT-late.app-r1.*, appprompt\VOID.txt).

Findings:
G1 (blocking as written) Rev 3 says the captured-high entries "must share one system part, else refuse". sha.txt records
  TWO variants (long 22 items, short 21 lacking one 9-line block; 43 entries, not 47): the registered refusal fires on its
  own source. Fix line: name the variant chosen (long, prompts.json[RE01]), the 43-vs-47 gap (which 4 ids have no capture),
  what the 9-line block is BY KIND (conditional follow-up/earlier-questions block vs profile/knowledge) and which items got it
  in the flight; replace "else refuse" with "two variants allowed, long chosen because <kind>; a third variant = refuse".
  If the block is turn-dependent, add a Limit: Live gets it on all 47 items, 3.5 HIGH got it on 22.
G2 "No per-item transcript" must be a build check, not prose: the build verifies the chosen system string is byte-identical
  across its >= 2 source items (ids recorded) and refuses otherwise.
G3 ans-spike (C02, C03, 02:25) exists: state it is a layout check only, never graded; ans-r1/ans-r2 re-run C02/C03 fresh;
  record its layout verdict (no schema change) before the build.
G4 Nit: report header names both sha12s (answer-system and router e29bf3810128), as the build record already requires.

Tooling (grade-rm\) CANNOT consume ans-rK as built. Must change, exactly:
 1. Registration pin: every tool hard-checks rev 2's sha 1c84221f... -> rev 3 sha 1baaabf2...
 2. Run names: APP_RUNS / meta keys / liveRowsRm family / own-name gate / summary.json keys / cal fixtures `app-r1|app-r2`
    -> ans-r1|ans-r2 (or an explicit recorded path map); add the registered refusal on reading any app-r* or *ROUTERPROMPT* file.
 3. Prompt dir: APPDIR appprompt\ -> answerprompt\; app-system.txt -> answer-system.txt in pins, the systemSha12 equality and
    the "prompt newer than first run" check. appPins pins EVERY file in the dir; answerprompt\ also holds batch.sh, spike.sh,
    and batch.done/analyze.txt written by the batch -> pin after the batch ends, or pin answer-system.txt + sha.txt only.
 4. promptSource REQUIRES the router composition (ROUTER_INSTRUCTION + context + ROUTER_BLOCK_B of routerInstruction.ts) and
    reads sha.txt in mkapp.mjs format -> would refuse. Replace with: new sha.txt format vs answer-system.txt; byte equality with
    the named prompts.json entry of the r2 flight; G1/G2 checks; record MAIN commit + file:function of the ANSWER prompt,
    Context toggle (NOT DERIVABLE allowed), profile/knowledge block, word ceiling, both sha12s.
 5. harness-diff.txt lives in appprompt\: keep reading it there or copy it to answerprompt\ (diff unchanged, line 68).
 6. markerStrings derives from the prompt file: re-point to answer-system.txt; keep route vocabulary ("hard"-only =
    `(no answer)`); build the rev 3 STOP (majority route-token turns = no grading), not built today.
 7. analyze summary gate must look up ans-rK entries (batch.sh runs `analyze.mjs bare-r1 bare-r2 ans-r1 ans-r2`).
 8. cal-rm re-run with renamed fixtures + a tampered answer-system.txt + the two-variant case; PASS before use; Opus review of the delta.
Not checked: the 9-line block's kind, the 4 uncaptured ids, prompts.json itself (search timed out), MAIN answer-prompt source.

Verdict: READY WITH FIXES (G1 + G2 in the registration and tooling items 1-8 BEFORE the batch build; G3/G4 wording).

## Review rev 3b + tooling (2026-10-17; sha256 01409ee5...8ab38c verified; no model, no .env, no answer text read)

Registration:
- G1 CLOSED (rev 3a: two variants named, long chosen, short + no-capture ids listed, third variant = refuse, cue Limit added).
- G2 CLOSED as a build check: tool G2 (i) 22/22 byte-identical = answer-system.txt, (ii) 0/47 on 4 counts + positive control
  (cal ok lines). Rev 3b text still says "(ii) not yet run": stale; state PASS in the result note.
- N1 sound + mechanical: extractCues port, then lib4s normalise; cue-only = `(no answer)`. verbalStreamFilter.ts byte-identical
  at 999b5152, cad31e77, 95dbe89e (same sha, 56659 chars); 95dbe89e is an ancestor of 999b5152. The tool strips ans-rK only;
  the A/A' no-op is CONFIRMED in the built packets (0 `CUES`, 0 `N|` cue lines in A 31 / A' 14).
- N2 sound (nothing stripped anywhere = symmetric).

Tooling vs rev 3b:
- Holding: ans-rK sources (app-r*/ROUTERPROMPT refused); cue-strip pin c7b8efc1be07; `__MORE__` kept; decision rule (a)(b)(c),
  -2, ties, both reps, pooled never decides; P6-REAL invalid -> A/A'; EASY slot ans-rK; common set 45/14 (cal rule + mutant
  sections: 0 FAIL). Launcher = grade6p launcher on model (claude-opus-5-5 x4), --setting-sources, strict-mcp, cwdprobe-1..3.
- Blinding (packets via key map, counts only): 139 = 47/47/14/31; packet `source` = "answers-pass" only; 0 bold/heading/
  backtick/$/bullet/numbered/newline/pipe/dunder tells on ANY side; avg chars 345/307 (ans r1/r2) vs 341/367 (A'/A).
  Residual: the word MORE occurs only in ans (RE01 r1, RH07 r2), 0 in A/A' of THIS batch (rev 3b's symmetry cites the 4s/6p
  batches): a 2-item Live tell. 3 `(no answer)` (ans-r2 RH09, RH10, RH15) are Live-only by nature.

Findings:
T1 (BLOCKING) Every tool pins rev 3a (librm RM_REG_SHA 4d45ce21...): under rev 3b cal-rm = 13 FAIL (each build-refusal case
  refuses on "REGISTER-rematch.md changed" before its own gate; the scratch full build writes nothing -> cal crashes ENOENT);
  compose and launcher will refuse too. Fix: RM_REG_SHA -> 01409ee5375a3a7c0dbad1e6079240a542e96165ac584cf53070499a9a8ab38c
  (+ header comments); cal-rm PASS on every line before use.
T2 (BLOCKING) The built batch's record pins RematchRegister = rev 3a (4d45ce21), not 3b. Its rules equal rev 3b's (same strip,
  same MORE handling), so content should not change, but it was not built under rev 3b. Fix: move grade-rm\blind + keyhold
  aside (no grader has seen them; do not delete), rebuild with the re-pinned tools, REQUIRE key sha256 495cbc37...95caf and
  all 5 packet shas equal to the old record (deterministic build); any difference = STOP and report.
T3 (non-blocking) Report the MORE ids (RE01 r1, RH07 r2) as a Live-only tell in this batch; one Limits line in the result.

Not checked: launcher dispatch-text sha vs grade6p (pin counts only), compose on real verdicts (none exist), the route-token
STOP branch (never exercised, per the tooling report).

Verdict: READY WITH FIXES (T1 + T2 before the probes / first grader).
