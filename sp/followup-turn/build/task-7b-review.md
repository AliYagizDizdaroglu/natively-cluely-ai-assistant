# Task 7b review — `interview60.answers.mjs --no-block` (BASE a338e65 .. HEAD f9c785d)

Reviewer: Opus, 2026-10-05 ~16:57. Inputs: plan "Global Constraints", "Review Focus", "### Task 7b"; `task-7b-report.md`;
`task-7b-package.diff`; WT `eq-build`; `SP\flight-eq\REVIEW-1.md` I6; controller rulings N1, n1, n3, N2.

SPEC: PASS
QUALITY: APPROVE

No Critical, no Important. Five Minors, none blocking; m1 is worth taking before the Task 8 review (two test lines).

## What I checked and how (synthetic inputs only; no captured prompt read, no key, no model call)

- **Vitest (MAIN's binary, cwd SP\eq-tmp, --root WT), fixture dir UNSET:** 3 passed (3). I did not run the fixture
  half: it reads the gated-turn files, which this review was told not to read. The reporter's 6/6 with the dir set is
  taken as reported.
- **Byte-exactness against the app's join.** The app's message is `parts.join('\n\n')` (WhatToAnswerLLM.ts:216-238). The
  block is pushed last, verbal framing only (:234-236). Then `${extra}\n\nINTERVIEWER JUST SAID:\n…` (:248-250), wrapped
  by LLMHelper as `CONTEXT:\n…\n\nUSER QUESTION:\n${message}` or the MEETING CONTEXT form (LLMHelper.ts:2534-2537). That
  `userContent` is what `capturePrompt` records (:2728). `formatBlock` = `${LABEL}\n- ${clip(parent)}`
  (earlierQuestion.ts:52-53), and clip collapses whitespace, so the parent line never holds `\n`. So with a block,
  `${block}\n\n` sits immediately before the marker, whether the block is the only part or the last of several. Without
  one, the same bytes have it removed. That is exactly what `splitEarlierQuestion` removes.
  - I rebuilt that join in a scratch probe: intent on/off × previous responses on/off × Live block on/off × {bare,
    CONTEXT, MEETING CONTEXT} × 4 parents (plain, multi-line, 900 chars, one containing the literal marker text).
    Result: **96/96** gave `strip(on) === off` and `block === formatBlock(parent)`, and the flag-off bytes were refused.
  - The CONTEXT case also carried a decoy `INTERVIEWER JUST SAID:\n` in the context before the block. It is handled,
    because the marker is searched from the label (`indexOf(MARKER, first)`).
- **Refusals on unexpected shapes (the original module):**
  - REFUSED: no block; block not the last context part; two labels (before the marker, after it, or inside the parent
    line); two parent lines; coding framing (`CONVERSATION:`); a single `\n` or `\n\n\n` before the marker; CRLF; a label
    not followed by `\n- `; a label only after the marker; a marker only before the label; a marker without its newline.
  - ACCEPTED, both unreachable from the app's join: a label glued to preceding text (m2); an empty parent line.
- **Mutants**, run on a scratch copy of `earlierQuestionArm.mjs` against the committed test's synthetic assertions.
  The WT was untouched; the copy's sha256 equals the WT file's (4d0adc4c…).

  | Mutant | Assertions failing |
  |---|---|
  | M1: drop the second-label clause | 2 (the two cases the implementer added; the plan's "two labels" case alone does not catch it, confirmed) |
  | M2 (n1): `slice(mi)` → `slice(mi - 1)` | 4 |
  | M3: `slice(0,-2)` → `-1` | 3 |
  | M6: drop the one-line check | 2 |
  | **M4: drop `endsWith('\n\n')`** | **0, survives** (m1) |
  | **M5: drop `startsWith(head)`** | **0, survives** (m1) |
  | M7: marker searched from 0 | 0; it only refuses more (safe direction), not a finding |
- **Harness, through the real CLI.** The WT dist was present at the time; the controller's later Task 8 work has since
  removed it. A `--import` preload replaced `fetch`: any request prints its host and whether the user bytes equal the
  expected stripped bytes, then exits 9 before a response exists, so nothing is written. The roster was scenario50.
  - **The stub is calibrated.** The plain captured arm (block kept) reached fetch with `userEqualsExpected=false`.
  - **The positive seam works with no network.** `--no-block --only S1Q04F --thinking HIGH` printed the header `…
    block=stripped from the captured prompt`. The request carried `userEqualsExpected=true`: the synthetic CONTEXT-wrapped
    capture with its block removed, byte for byte, with the system untouched and thinking HIGH.
  - **Refusals, all exit 2 with no FETCH line.**
    - `--only S1Q04F,S1Q06F`, where S1Q06F has no block, refuses the whole run and names S1Q06F.
    - `--model openai/gpt-oss-120b` is refused.
    - `--no-cues` is refused.
    - A missing `--tag` is refused.
    - Without `--only`, the run is refused by the pre-existing uncaptured check.
  - **No network call can precede a refusal.** Every `--no-block` check runs at module level: option checks at :116-122,
    the precheck at :322-326. They all come before the loop, which holds the harness's only `fetch` calls (:166, :234).
  - **No store file was written.** No `*rv7b*` file exists, and `git -C WT status --short` stays empty.
- **The variant tag:** `--tag` is required (:118), and `ARM = ${MODEL}_${TAG}` can never be the plain-arm file name
  (:135-138). `--cues` and `--no-cues` are exclusive with `--no-block` (:119). With `--no-block`, `cueVariant` is
  identity, so `blockVariant(cueVariant(x))` changes the user turn only. `sentSystem` (:354) is still right: the block
  lives in the user turn.
- **The diff matches the plan text of Steps 3 and 6 line for line.** The only deviation is the two added refusal cases in
  the test (justified by M1; checked above). Gates are as reported: root tsc 0; electron tsc = the six baseline errors.

## Findings

### Critical
None.

### Important
None.

### Minor
- **m1. Two refusal clauses are uncalibrated.** At `electron/test/golden/earlierQuestionArm.mjs:32` (`!user.startsWith(head,
  first)`) and `:36` (`!removed.endsWith('\n\n')`), deleting either clause leaves the committed test green (M5 and M4: 0
  failing). Yet each flips a refusal:
  - a block followed by a single `\n` before the marker becomes ACCEPTED;
  - a label not followed by `\n- ` becomes ACCEPTED.

  Both shapes are unreachable from the app's join, so the stripped bytes are right today. Only the "refuses rather than
  guesses" claim is unproven for these two clauses. Fix: in `earlierQuestionArm.test.ts:87-95`, add
  `expect(splitEarlierQuestion(\`${BLOCK}\nINTERVIEWER JUST SAID:\n${TRANSCRIPT}\`, LABEL)).toBeNull()` and
  `expect(splitEarlierQuestion(\`${LABEL}\n${PARENT}\n\nINTERVIEWER JUST SAID:\n${TRANSCRIPT}\`, LABEL)).toBeNull()`, then
  re-run M4/M5.
- **m2. The label's left edge is not checked** (`earlierQuestionArm.mjs:31-32`). A label glued to preceding text
  (`…</intent_and_shape>${LABEL}\n- …`) is ACCEPTED. The strip then yields bytes the app cannot produce. This is
  unreachable: the block is always its own join part. If it is tightened, the check must be `first === 0 ||
  user[first - 1] === '\n'`, NOT a `\n\n` rule. With CONTEXT wrapping and no other part, the label follows
  `USER QUESTION:\n` (a single `\n`; my probe's bare-block CONTEXT case). Note only; not required.
- **m3. The refusal text names one cause for three** (`interview60.answers.mjs:324`). "carries no EARLIER QUESTION
  block immediately before INTERVIEWER JUST SAID" is also printed for two labels, a malformed block, or a coding-framed
  capture. Under REVIEW-1 I6 an operator will meet exactly this line for an id the amendment's predicate put in G_twin
  (see below), so "carries no single well-formed EARLIER QUESTION block immediately before …" would point them at the
  right cause. The id-only rule is respected: no prompt bytes are printed.
- **m4. Records carry no variant stamp, so a reused tag can mix arms silently** (`interview60.answers.mjs:348`, `:358`).
  Records are stored as `{ ...item, model: ARM, ...r, checks }`, and the resume skips ids already answered (:332). A
  `--no-block` run given the tag of an existing captured arm would therefore keep that arm's block answers and label the
  file as no-block. Nothing in the file could reveal it. This is pre-existing and shared by `--cues`/`--no-cues`, and the
  plan says "Nothing else in the file changes", so it is not a 7b defect. It is guarded only by the flight registration
  naming distinct tags (`captured-no-block-high-r1…`); the registration's harness edit should state that.
- **m5. The fixture half skips silently on a mistyped dir** (`earlierQuestionArm.test.ts:106-107`). A wrong
  `NATIVELY_EQ_PARITY_DIR` gives "3 passed", the same as no dir, because the empty `describe` registers no tests.
  Ruling n3 records this correctly as "3 passed, 0 skipped", where the plan's Step 4 text said "3 skipped". The Global
  Constraints allow the committed test to skip, so the risk sits with Task 8 Step 2: it must assert **6** tests, not
  "passed".

### Observation (no finding)
- `interview60.answers.mjs:121`: a dist without `earlierQuestion.js` crashes with exit 1 and a MODULE_NOT_FOUND stack
  naming the path, not a named exit 2. It is loud, and comes before any fetch. Acceptable.

## The reporter's Step 5b concern (NATIVELY_ROSTER): CONFIRMED, already ruled N2
- **Why it fails without the variable.** `roster.mjs:36` defaults `ROSTER_NAME` to `interview60`, and
  `interview60.answers.mjs:303-305` refuses an `--only` id outside that roster's mains. So without
  `NATIVELY_ROSTER=scenario50`, Task 9 Step 5b (plan :1884) exits 2 with `--only names questions not in roster
  interview60 …`. That is the right code with the wrong message, so the exact-text check would fail or, worse, be
  read loosely.
- **I could not re-probe it.** The WT dist was gone by then (exit 1, `prompts.js` not found). The claim stands on the
  code read plus the reporter's run.
- **A second precondition for the same step.** The uncaptured check (:312-313) runs BEFORE the `--no-block` check. If
  s50m's `interview60.prompts.json` has no S1Q04F entry, Step 5b gets `--captured has no prompt for: S1Q04F` instead.
  The controller should confirm the key exists (keys only) before relying on the message.

## REVIEW-1 I6: does refusing the whole run on one block-less id behave correctly? Yes, with one condition on the amendment
- **Whole-run refusal is right.**
  - The G arms are paired by (id, rep) against the in-app block arms.
  - Skipping the bad id silently would shrink or shift the paired set without a trace in the graded output.
  - Sending that id's prompt unstripped would bench block against block.
  - Refusing is free: the precheck runs before any request (P1 above: exit 2, no FETCH, no file). The operator fixes
    `--only` and re-runs at zero quota cost.
- **The condition: G_twin must use the harness's own predicate.** The amendment should define it as `{id ∈ G :
  splitEarlierQuestion(prompts[id].user, LABEL) !== null}`, computed from the BUILT module the flight runs, not as "the
  captured prompt carries the LABEL" (`includes(LABEL)`). The two disagree on any capture where the label appears but is
  not one block immediately before the marker. Examples: a label also present elsewhere, or a block followed by a Live
  block reordering (none expected, but I6 exists for unexpected doubles). With `includes`, such an id enters G_twin and
  the whole `--no-block --only <G_twin>` run exits 2 at flight time. With the shared predicate, it is named in
  G \ G_twin with its cause.
- **If the amendment keeps `includes(LABEL)`.** It must then say that a `--no-block` exit 2 is an instrument
  disagreement to resolve and name, not a VOID and not a reason to drop the id silently.
