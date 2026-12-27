# User rulings for followup-live, 2026-10-26 ~23:10 (the user replied "defaults")

- R1 Backstop: NO follow-up detector. After any unclean event (parent Live answer cut / case C appended, router drop or
  reconnect, superseded turn, or an opened turn that was never dispatched / Live output not shown), Live display is
  blocked for the NEXT opened turn, whatever its kind; that turn shows the pipeline. Rationale: unclean Live parents are
  rare (measured 2026-10-26 over 12 runs: 1 appended of 174 live-shown, 0 superseded, 12 router closes incl. drills);
  cost about 1–2 Live answers per hour. The normal pipeline-parent case is guarded by the prompt layer (Live knows it said
  "hard"); the replay measures that with its own leak bar.
- R2 Scoring set: a new blind fu32 (32 chains), written and labelled by separate fresh Opus agents, local SAPI voice,
  frozen by sha; live40 is the mains-spill guard only.
- R3 Budget: 4 replay runs (~90 min each) over 2 nights, ~444 Live turns; the small Live probes go first and must show no
  quota closes before the runs are planned.
- R4 Pipeline comparator: bare 3.1-lite LOW.
- R5 Feature flag: add one, default OFF until a watched flight passes.
- R6 holdout40: not used at all.
- Accepted: all important findings 3–8 of PREREG-REVIEW.md, and blocking 1 (one continuous Live session per arm, no
  resumption, as the app does).

## Controller ruling 2026-10-26 ~23:40 (after REV1-RECHECK READY WITH FIXES; the user may override)
- R1 refined, consistent with its stated intent ("Live may have answered it unseen"): an opened turn that was never
  dispatched counts as unclean ONLY if Live produced words (not "hard", not empty) for it. A dropped turn on which Live
  stayed silent or said "hard" blocks nothing. Reason: undispatched turns are common (re-check: 1-3 per run on interview
  rosters, 14-18 on small-talk smokes, where the dropped turns are small talk Live should stay silent on); blocking after
  each would cost Live answers for no safety gain. If the code cannot tell whether Live spoke for an undispatched turn,
  fall back to R1 as written (block).
- A missing or evicted P (no previous opened turn found) = not clean (review finding 3 as accepted).
- Any quota close in P3, P4 or P8 = stop and report to the user (R3 exactly).

## Controller rulings 2026-10-27 ~02:45 (after REV2-RECHECK READY WITH FIXES; the user may override)
- Add the prev-undispatched-late block (re-check finding 1) and check the parent across skipped turns (finding 2), as the re-check specifies: when unsure, block (R1).
- 5.9 blocked-Live-answers bar: blocks caused by a deliberate fault drill (router-drop) do NOT count toward the per-hour limit but are reported; 5.9 must hold on both a small-talk roster (st25 type) and the flight roster, named now.
- Abnormal closes: any abnormal close in P8 is reported to the user before runs are planned; a voided run re-flies at most once and only with the user's approval (R3 budget).

## User answers 2026-10-27 ~03:10 (verbatim where quoted)
- Freeze A+: "do as recommended but I am having concerns of parent questions getting lost after a while, like chain questions of 4-5 or maybe more, how can we make it safe?" -> accept both R1 refinements + 5.9 pooled runs; ADD deep-chain safety (controller, rev5): fu32 must include chains of depth 4-5 and callbacks to OLDER questions the pipeline answered (with a clean Live step in between); new bar: 0 Live answers on callbacks to a question Live did not itself answer; deep-chain results reported by depth; continuous-session runs place deep chains late in the session; P8 soak checks Live still holds a chain's root late in a session (sliding-window compression). If the prompt cannot hold the callback bar, FAIL, never loosen.
- Overnight Gemini calls: "probe on your initiative before committing deep" -> small probes allowed (no-call probes, P0/P5, then P3/P4 if GO); no replay nights, no P8 soak, no A8 replay until the user is back.

## User ruling 2026-10-28 ~00:35 ("lets proceed on what you recommended")
- A+ after P5 STOP: option 1 = narrow the backstop and re-run P5 against the SAME 2/h limit (never renegotiated): (a) the first dispatched turn of a meeting is never blocked for lack of a parent (it cannot be a follow-up); (b) a pipeline-shown parent counts as unclean through spoken Live words only when those words were a real answer, not an invalid fragment (threshold fixed before re-running P5, from the app's own invalid/fragment definition). If P5 still exceeds 2/h after narrowing -> drop A+ (no further narrowing rounds). The P1 context deviation (replay 3545 chars vs app 266) must be fixed before any replay.

## Controller ruling 2026-10-28 ~01:30 (REV9-CHECK finding 1; the user may override)
- (b) applies to the parent's DECIDER router turn only; any other spoken RT of the parent (dup / stray) stays judged by spoke() and blocks, as in rev8. Reason: the stricter of the two readings the re-check offered; the user's ruling narrowed only "a real answer vs an invalid fragment" for the parent's own answer.
