# Review of the fix-1123 spoken-commands bench against REGISTRATION Revision 3 (sha12 3af6c320e1bd)

Reviewer: fresh Opus, 2026-11-23 ~11:55 TST. I read every .mjs file, README.md, REPORT-build.md, the registration, the runner (MAIN `interview60.answers.mjs`), `verdictOf`, the grader prompt and the dist `cutAtWordBudget`. I ran `node cal.mjs` (CAL OK: 242 checks, 1 deliberate fetch, 0 sockets). I called no model and touched no run file.

## Verdict: APPROVE WITH FIXES

The call-side pieces that are running now (build-arms gate, the T insertion, the ledger preload, the runner invocation, move-to-runs) match the registration, and the live ledger shows the preload works: 115 attempts, all 200, `C1` moved to `runs/` for both models. The bars in `bars.mjs` compute what §0 and cut 1 say. Two Critical findings must be dealt with before anything is scored or resumed. Finding 1 means `score.mjs` cannot return anything but VOID today, and no resume is possible. Finding 2 is a process breach that needs a ruling from the user.

## Critical

**C1. Both deadlines are 5 hours early (UTC+8, not TST = UTC+3).** `common.mjs:45-46`:
`RESUME_DEADLINE_ISO = '2026-11-23T06:00:00Z'` is 09:00 TST, and `VERDICT_DEADLINE_ISO = '2026-11-23T07:30:00Z'` is 10:30 TST. I checked the machine clock: `Turkey Standard Time`, `11:53:54+03:00` = `08:53:54Z`. Both deadlines are already past. Effects:
- `score.mjs:207` adds `late` to the VOIDs, so every verdict is VOID unless `--ignore-deadline` is passed, and that flag is rehearsal-only.
- `run-bench.mjs:140` refuses every `--resume`.
- `cal.mjs` does not check either constant.

Fix:
```js
export const RESUME_DEADLINE_ISO = '2026-11-23T11:00:00Z';   // 14:00 TST (UTC+3)
export const VERDICT_DEADLINE_ISO = '2026-11-23T12:30:00Z';  // 15:30 TST (UTC+3)
```
Then add a cal case: `Date.parse(RESUME_DEADLINE_ISO)` equals `Date.parse('2026-11-23T14:00:00+03:00')`, and the same for 15:30. Re-run cal.

**C2. The Gemini calls started before this review (process breach of §2 and §6).** §2 says "an Opus review of the adaptation comes before any call". The ledger records the registration at 08:51:57Z and the first call at 08:52:06Z (11:52 TST), and this review began after that. The registration sha was recorded before the first call, which is correct. I found no defect in the code that produces the calls (see the verdict paragraph), so the answers collected so far look usable. Whether to keep them is the user's or controller's ruling, not the code's. Record that ruling in the pass record. Code fix: none.

## Important

**I1. Cut 2 is not enforced, so `score.mjs` can print PASS when the registration says the rule stays out.** §6 cut 2: "If grading is still running at 15:15 … No partial reading; the rule stays out." `score.mjs` checks only the 15:30 deadline. If a grader session ends at 15:20 and the score runs at 15:25, it reads PASS. Fix: in `common.mjs` add `GRADING_DEADLINE_ISO = '2026-11-23T12:15:00Z'` (15:15 TST). After `launchProblems` in `score.mjs:199`, add:
`if (!process.argv.includes('--ignore-deadline') && launches.some((r) => Date.parse(r.endedAt) > Date.parse(GRADING_DEADLINE_ISO))) voids.push('grading still running at 15:15 TST (cut 2): the rule stays out');`
Also make `run-graders.mjs` refuse a launch after 15:15 TST.

**I2. The verdict files are not bound to the clean session that produced them.** `score.mjs:199-200` checks that each tag's last launch record is clean, then reads `verdicts.<tag>.json`. It never compares that file with the record's `verdictsSha12` or `pairsSha12`. Both pairs files use the same opaque keys `q001…q106`, so a verdict file copied or written for the wrong file passes `verdictFileProblem`. `join.mjs` only checks the pairs text against the refiltered text, not the verdicts against the pairs. Fix: in `score.mjs`, for each tag take the last record `L` and VOID unless both hold:
- `sha12(readFileSync(verdicts file)) === L.verdictsSha12`;
- `L.pairsSha12 === rec.pairsSha12[tag without .g1/.g2]`.

Optional: make keys unique across files (for example `q001–q106` in the first file and `q107–q212` in the second). They stay opaque.

**I3. The VOID and resume state is shared by the two parallel processes, so a VOID on both models cannot be resumed as registered.** §4 allows one resume "for the missing calls only" and raises "that model's cap" to 330 after a cap VOID. The defects:
- `VOID.json` is a single file that each process overwrites (`run-bench.mjs:153`), so the second VOID hides the first one's reason and model.
- `resume.json` is global (`:139`), so after one model resumes, `--resume` for the other is refused. That model can then only run without `--resume` because the file was renamed (`:154`), and always at cap 260.
- `effectiveCap` (`:112,143`) uses the reason in the shared file, not this model's reason, so the wrong model can get 330.
- A cap VOID on one model does not stop the other process. §4 says "All calls stop at once". Only the daily-quota stop reaches the other process, through the ledger.

A 503 storm makes a hole VOID on both models at once, which is the likely case. Fix:
- Write `VOID.<mk>.json`.
- Record the resume as one event in `resume.json`: `{at, models: {m35: cap, m31: cap}}`. A model may resume once if it has its own resumable `VOID.<mk>.json` and the resume started before 14:00.
- Set the cap from that model's own VOID reason (`cap` → 330, otherwise 260).
- Before each spawn (`:165`), refuse when the other model's VOID file exists with a non-resumable reason.
- `export-pairs`, `run-graders` and `score` must check `VOID.*.json`. Leave the `VOID.1.json` archives out of that check.

**I4. An empty answer is counted as a hole and is asked again (resampling), but §4 does not list it as a hole.** §4: "A hole is a missing answer, an answer whose finish ≠ STOP, or an answer stored with a transientError." The code adds two more cases:
- `common.mjs:105` `isHole` also counts `!e.spoken`, so `run-bench` asks again an answer that the filter chain emptied (the runner re-asks any entry without `spoken`, runner l.332, because run-bench spawns it with all ids).
- `refilter.mjs:36` marks `hole: !r.text`, so an answer that the heard chain empties is dropped from both arms (≤ 2 per block) instead of graded.

The judge's own rule is that an answer the candidate never heard is wrong. Both paths remove exactly the harm a prompt rule could cause, an unspeakable answer, and that pushes towards PASS. The snapshot at 11:55 had 0 empty answers, so this may be moot. Fix:
- In `run-bench`, compute `left` with the registered definition (`!e || e.transientError || e.finish !== 'STOP'`) and spawn the runner with `--only left.join(',')`, not every id, so an empty STOP answer is kept.
- In `refilter`, store an empty heard text as `{hole:false, text:''}` and send it to the graders.
- Report the count of empty answers per arm. If the run ends with any empty answer already re-asked (the run-bench log shows "missing N" after a pass whose ledger shows only 200s), list it in the pass record.

## Minor

**M1.** `run-bench.mjs:122` accepts `--cap` up to 330 on a first run. §4 allows 330 only on a resume after a cap VOID, and every other run stays within 260. Fix: refuse `argCap > 260` unless `resumed && voidReason === 'cap'`.

**M2.** `score.mjs` does not check the ledger itself. Add VOID when `dailyHit(readLedger(D.ledger))` holds, when any model's attempts exceed its cap (260, or 330 after a recorded cap resume), or when the first `registration` line with `sha12 === REG_SHA12` does not come before the first attempt.

**M3.** `ledger-core.mjs:27` `readLedger` throws on a half-written line from the other process. In the preload this costs one runner retry. In `run-bench`'s `mayLaunch` it crashes the process and leaves the answer file in MAIN's golden folder, so the next run refuses because of that stale file. Fix: skip a final line that does not parse, and only that line. Any earlier unparsable line should still throw.

**M4.** Cut 1 was chosen by plan (registration header), not by its trigger. Calls started at 11:52 TST, earlier than the "after 13:15" condition. The header makes this legitimate, but the pass record should say so.

**M5.** Joining depends on keys being unique only within one file, and `score.mjs` does not check that each stored runner entry's `model` equals `${MODELS[mk].id}_${tag}`. Add that check in `refilter` (the run file names make a mismatch unlikely).

**M6.** §3 asks for a check that the grader-prompt path has no commit since the 11-22 grading. The content check (`sha12 dfed74d41014`, verified now) is stronger, so state the substitution in the pass record.

## What matched the registration (checked, no finding)
- Bars, in cut 1 and in the full design:
  - P0: missing C answers add no flag form and count as acceptable.
  - T1 and T2: missing T answers count as a flag form, as not acceptable and as delivery 0; the 20 slots are 2 models × reps 1–10.
  - N1: −4 of 86 in cut 1, −6 in the full design, after the paired drop.
  - N2 follows R6: at most 1 new id that both graders mark wrong, none of the 6 tool ids, and total wrong T ≤ C + 2.
  - N3 in cut 1: C 2/2 and T 0/2; an id with a dropped pair is skipped and listed.
  - N4, W1 (with the pre-cut words and the count of cut answers reported), D1 (`m` after deleting lowercase dunders, with the +2 slack), D2 (+1), and D3 (per word, per id).
- First match wins: VOID, then INCONCLUSIVE on a P0 miss, then FAIL, then PASS.
- `classify` follows the flights' `verdictOf` and includes delivery.
- Refilter is the app chain as written in `WhatToAnswerLLM.ts:467-490`: `stripUnknownMarkers` is outermost, `cutAtWordBudget(SPOKEN_WORD_GUARD)` comes last, and the text is fed one character at a time.
- Blinding:
  - Each pair gets its own seeded coin, and the units are shuffled per file.
  - The items carry no arm, model or rep.
  - The key sits in `keyhold/`. A grader may read only the prompt and its own pairs file and write only its own verdicts file, and its cwd is a fresh folder under `grade/grading/`.
  - No `CLAUDE.md` exists in any parent folder of the grader cwd (`sp/` has only `CLAUDE.md.bak`).
- Join: exact key-set equality, the pairs text equal to the refiltered text, no cell graded twice, and every answer that needs a grade has one. Each failure is a VOID.
- The grader runs:
  - The lock lets only one session run at a time.
  - Each session gets a fresh cwd.
  - Each session is checked afterwards for the model pin, memory, tools and keys.
  - A tag may be relaunched once, the records are capped at 6, and a timeout counts as unclean.
