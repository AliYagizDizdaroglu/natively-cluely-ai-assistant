# score-b1.mjs review (scoped, Opus, 2026-10-11)

Target sha256 `d9c11d920f415fb7038ecb492299f75be97c5ea042cbc00da70298a5ecc599a9` (verified). Read against PREREGISTER-b1-final.md section 1-4, USER-CONFIRMATIONS-b1-final.md, USER-RULINGS item 9. The scorer was not run; no run-folder text was opened.

**Verdict: CHANGES (small).** No bar threshold is mis-read. Two paths can print FAIL where the registration says INCONCLUSIVE, and one can print PASS without a check the registration needs. None of the three is triggered by the facts in the pre-grades output, but they must be closed or ruled moot before the scorer is believed.

## Correct as registered (checked)
- Bar 1: `accMet 42`, `accFailMax 39`, roster 47 (l.27). `accept` = both graders correctness 2 and on_topic 2; `isWrong` = either grader correctness 0 (l.49-50). An unanswered item counts as not acceptable (l.325-327). Counted on the item's first in-hour dispatch, play window `OFFSET_MS` 1150 (l.35, l.322-330). A double's extra answer counts for wrong only (l.319, l.296-297).
- Bar 2: the text half > 0 gives FAIL (l.341-342). Live-shown wrong comes from the in-app pair on `shown=live` turns (l.320). No branch-B (blind) code is present, so nothing blind can gate.
- Bar 3: reader `SPEED shadow_first_token q_src=all`, p50 <= 4100 and p90 <= 5400 (l.350). NOT MET gives INCONCLUSIVE only.
- Bar 4b gives INCONCLUSIVE only. Bars 4a and 4c give FAIL.
- Bar 5: shortfalls give INCONCLUSIVE only (l.367-374, l.393). Router down > 2.0 min gives VOID through the reader, and the limit is checked as exactly 2 (l.94-96).
- Bar 6: an OBS failure gives VOID. Q1 yes is needed for PASS; Q1 not-sure gives INCONCLUSIVE; Q1 no / Q2 yes-during / Q3 yes-during / none give VOID (l.261, l.266-269, l.376-380, l.399, l.410).
- Order: VOID, then FAIL, then PASS, else INCONCLUSIVE (l.406-411). PASS also needs integrity 0, no grading problems, the deadline kept and q1 yes.
- Pin and memory: a slot counts only when its LAST launch record has exit 0, its own slug, memory ABSENT, the exact pin in both CLI and transcript, `pinned` true, tools in Read/Write/Edit, the launcher sha, and the pairs/verdicts hash binding (l.465-480). Anything else drops the slot's verdicts, so a missing-pin or memory-LOADED grade cannot count toward PASS or FAIL. A same-session g2 is refused (l.514).
- Reported arms (slots 6-8) go to a separate `reportedProblems` sink and never enter the verdict (l.524-531, l.445-447).
- Deadline: reset + 6 h = 2026-10-12T19:00Z, which matches Mon 22:00 TST (l.34). The rule is the later of that and run end + 24 h (l.592).

## Findings

| # | sev | lines | finding | fix |
|--|--|--|--|--|
| F1 | **Important** | 334, 407 vs 401 | **Late grades can still FAIL.** `wrongShown` and `accN <= 39` push FAIL whether or not `gradingLate` is set, and FAIL is checked before INCONCLUSIVE. Section 3.4 says a missed deadline makes the run INCONCLUSIVE and "No later grade changes that." | When `gradingLate`, skip the grade-based FAIL lines (wrong shown, acceptable <= 39). The text half, 4a and 4c still FAIL. |
| F2 | **Important** | 326-328, 335 | **The acceptable <= 39 FAIL counts UNREADABLE items as not acceptable.** These are join defects, `first:` items and missing decisions, where an answer exists but the scorer could not place it. The registration's "no answer = not acceptable" covers items with no answer, not unreadable ones. Section 2 also says an unreadable turn gives INCONCLUSIVE. A join defect could therefore print FAIL. | FAIL only if `accN + (items made UNREADABLE that hold a pair) <= 39`. Otherwise the run is INCONCLUSIVE through the UNREADABLE row. |
| F3 | **Important (a PASS path)** | 582, 586 | **Bar 4c's Live scan reads `t.text` only.** If the entries of `router-live.json` keep their text under another field, or the file has an unexpected shape (an object whose values are not answers), every Live text scans as `''`, and 4c is MET without anything being read. `scanned` counts entries, not texts. I could not check the real file's field name: the sandbox refused the keys-only probe, and the budget was spent. | Refuse unless every Live entry has a string `text` (a check at the boundary). Calibrate it with one entry whose leak sits under a differently named field. |
| F4 | minor | 207, 213, 354 | **4a FAIL includes missing, orphan and duplicate rule lines.** A failed answer that never logged its rule line would turn a bar-5 shortfall (INCONCLUSIVE, never FAIL) into a FAIL. Defensible as "one rule line per pipeline answer", but it is an interpretation. For this run it is moot: pre-grades shows 48 dispatches, 24 sent / 24 skipped, 0 mismatches. | State it in the result, or count a missing rule line as FAIL only when that dispatch has a shown pipeline answer. |
| F5 | minor | 263-264 | **Two VOID lines are not in the registration:** `RUN EXIT` != 0 and a missing `flight.done.json`. They stand in for "user aborted", and the report discloses them (§5). Because VOID outranks FAIL, a non-zero exit for some other cause would hide a FAIL. For this run it is moot: pre-grades did not VOID. | Name them in the result as proxies. |
| F6 | minor | 407-409 | **FAIL is printed as final even when the human answers are not recorded or g2 is still pending.** A one-grader FAIL is correct (either grader's 0 counts). But "Q unanswered = VOID" could still outrank it. For this run it is moot: the answers are recorded. | Print "FAIL (not final)" when `!humanRecorded`. |
| F7 | info | 319 | `wrongShown` scans every pair, out-of-hour ones included. That fits "0 wrong across all in-app answers". | None needed; say so in the result if a probe pair exists. |

## Process note (not a scorer defect)
The report (§4) says the gating grades `inapp.g1|g2` landed at 22:37-22:38, **before** this review. Section 3.5 says both derived files are Opus-reviewed "before any grader launches". The implementer's first uncalibrated run also read those grades and printed a verdict, which is not saved. The controller should record this deviation in the result note.

## Not shown
- The scorer and its calibration suite were not re-run. The calibration claims (103/103, 46/46 mutants) are taken from the report, not observed.
- F3's field name was not verified on the real file.
- The real reader's VOID output (exit 3) and a real supersede, append or double are synthetic only (report §5).
