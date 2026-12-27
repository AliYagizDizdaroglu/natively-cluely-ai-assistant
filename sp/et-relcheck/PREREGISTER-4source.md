# PREREGISTER: 4-source hard-question check — rev 2 (2026-10-13, before any grade exists)

Question: can a Live variant, with the 3.5-lite HIGH answer as backup when Live apologizes or gives
no answer, answer HARD questions as well as 3.5-lite HIGH alone? Context: RESULT.md here
(apologies only on HARD; LOW 5/54, MED 11/54 pooled over 2 reps).

## Pinned files (full sha256; the scorer recomputes each and refuses on mismatch)
- Q = natively-lab\sp\router-default\stage\task-12\electron\test\golden\live40.questions.mjs
  e820f5bbc78552204c0d70d521d9a26f0431e1dec6e10550d38f2ef48f07d9c2 (the other copies hash b4fddc1d… and are NOT used)
- I = natively-lab\sp\live40\items.json  e531772bdc6e9c23865156286d8441c51521c62be74413bc56322090c81b2aaf
- Detector = et-relcheck\analyze.mjs (ERR_RE, itemTurns, classify)  23040922979fd3e8bb81613e20c1c15f59741815f3fb25eb827fffdfaff72ce9
- Harness = et-relcheck\run.mjs  4fcfd5de13102ea733367268cba64ad77424f683429bb4b4c03e770ae4c4d1a3
- Rubric = router-default\grade\rd-grader-dispatch.txt  ad35cdefdd086dbca3e08ff41672622e586a2de9b119691ba36068e6a5f6d822
- Rubric definitions (correctness/on_topic 0-2) = MAIN electron/test/golden/interview60.grader-prompt.md  dfed74d4101469bc3f24351119f2a804457bec2aa088d182fa747511a4e3be90; launcher pattern = router-default/grade/launch-grader-rd.mjs  edfef2aa8a98a64862d11e2031e06169d744da521a2ba2b76a5a0c2d1c1c5bd2 (rev 2a, N1: pinned before any grade).
- A's answers file: only bf05b5c5…cde9f685 was recorded. Before any grader runs the scorer prints its
  full 64-hex sha; it must start bf05b5c5 and end cde9f685 or scoring stops. That full sha is then pinned.

## Items
- Mains = the 31 item ids of A (no follow-ups). Check: they equal the ids in I with no `parent`; else stop.
- EASY/HARD = I's `route` field (what analyze.mjs reads). Q's `level` carries the same EASY/HARD in this
  copy; any id where Q.level != I.route stops scoring. (Q has no main/follow-up field; F1.)
- The scorer prints the EASY/HARD split of the 31 mains before grading; that HARD count is the n of every
  HARD row (A's included). Question text in the batch = I's `text`.
- Every source covers all 31 mains; a missing item stops the scoring (no imputation).

## Sources
- A = 3.5-lite HIGH bare, flight 2026-10-13T03-23-31-b1-final-r2, interview60.answers.gemini-3.5-flash-lite_high.json.
- B = plain `gemini-3.8-live`, no thinkingConfig: runs/bare-r1(.json + .answers.json), produced by run.mjs
  playing all 47 items in the same chains (follow-ups played, not graded). Its code diff vs the harness sha,
  if any, is recorded. One re-run allowed only for notplayed items or an abnormal close, decided from
  analyze.mjs's summary line before any answer text is read.
- C = gemini-3.8-live-extended-thinking LOW, runs/low-r1. D = same, MEDIUM, runs/medium-r1.
- All Live sources are read only through analyze.mjs on runs/<name>.json + runs/<name>.answers.json.

## Detector mapping (Live, per item; analyze.mjs as pinned)
- apology = outcome `error`. non-answer = outcome `nonanswer` OR `silent`. missing = `notplayed` (stops).
- `answered` with errAfterAnswer = answered. `cut` = answered, graded on the text it has.
- Graded text = classify().out.text only (the answering turn). `nonanswer` = the holding turns' text
  concatenated. `silent` = the literal string `(no answer)`.

## Grading
- 124 answers (4 x 31), shuffled with a recorded seed, split into pairs files of <= 40 items. Each item
  has a random key; the key->source map is written and its sha recorded before the first grader runs,
  and is opened only after all verdicts exist.
- All sources pass through one normaliser (markdown stripped: headings, bullets, emphasis, code fences).
- 2 graders per file, `claude -p --model claude-opus-5-5 --setting-sources project,local`; memory must
  read ABSENT in each transcript, else that grader re-runs. A grader output with a missing key, malformed
  JSON or out-of-range score re-runs (max 2 attempts per grader per file); still failing = batch VOID.
- acceptable = both graders correctness 2 AND on_topic 2. wrong = either grader correctness 0.
  An item that is neither counts as neither. Apologies/non-answers are graded like any answer.

## Outputs
1. Per source, EASY and HARD separately: acceptable and wrong, joint and per grader.
2. With fallback (B, C, D): each apology or non-answer item takes A's grade. Report substituted count,
   and the no-fallback HARD counts beside the fallback counts.
3. Detectability (Live): apology = clip end -> first outputTx of the `error` turn (startMs);
   non-answer = clip end -> last holding-turn text + 30 s (the quiet rule); silent = 30 s. p50/p90, n.
4. Latency, REPORTED ONLY (not gating; instruments differ): Live start = startMs of the answering turn,
   end = endMs (lastOutputTextMs), both from clip end incl. ~0.7 s tail; A = arm `ttft` / `total` from
   request send, after the app's endpointing.
5. DECISION per Live variant (B, C, D), HARD mains, WITH fallback. CANDIDATE if all of:
   - acceptable >= A's HARD acceptable - 2 (same n)
   - wrong <= A's HARD wrong
   - substituted HARD items <= 3
   - detectability p90 <= 3.0 s over apologies AND non-answers together (vacuous if none). A
     non-answer always exceeds 3 s, so any substituted non-answer fails this clause.
   else NOT A CANDIDATE. The -2 margin = bench C grader spread ([38,40,40], [39,39,40], [39,39,40]);
   the per-grader counts of this batch are reported to check it.

## Known limits (stated now)
- One run per Live source: sampling noise unmeasured (RESULT.md: apologies 2->3 LOW, 6->5 MED between
  reps). A is a single flight sample.
- Prompt confound: Live uses the et10 harness prompt (s50k + S1Q02 context + LIVE MODE); A the app's.
- Blinding is partial: spoken style and canned apology/holding lines still reveal Live; ASR errors in a
  Live transcript are scored as the model's.
- HARD n is small; at ~15 the -2 margin is ~13% of n; a 1-2 item difference is noise.
- Fallback assumes A's answer is available in time; its latency is not added to Live's.
- A's full sha and the HARD n were not computed at registration (see Pinned, Items).

## rev 2 changes (review PREREG-4source-REVIEW.md)
- F1: split from I.`route`, Q pinned by full path; Q.`level` holds EASY/HARD here (review was wrong on
  that copy), mains from A's ids + I.`parent`.  F2: latency is reported, not gating (option b).
- F3: non-answer detectability defined; clause covers both.  F4: substituted HARD <= 3; no-fallback shown.
- F5: outcome mapping.  F6: graded text defined.  F7: B protocol + re-run rule.  F8: files, keys, map.
- F9: grader failure rule.  F10: normaliser + limit.  F11: denominator and "neither".  F12: per-grader.
- F13: full hashes; A's is checked by prefix/suffix and pinned before grading.
