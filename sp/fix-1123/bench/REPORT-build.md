# Bench build report (Sonnet implementer; saved by controller — the subagent could not write files outside its brief)

Status DONE_WITH_CONCERNS. Built against REGISTRATION Rev 3 sha 3af6c320e1bd (common.mjs pins it; build-arms/run-bench/score refuse on mismatch).
cal.mjs: CAL OK 242 checks (re-run by controller 11:51: same). No-network proof: 1 deliberate fetch attempt, 0 sockets/http/dns.

Calibrated: ledger preload in a real child (cap 2/5 -> exit 87, 3rd never sent; 429 no quotaId / PerMinute transient, PerDay stops both);
detector 18 HIT / 7 NO-HIT + marker 5 (census regex misses `(--hard)`, `ls -la`); build-arms gate on 44 real captures + 6 refusals;
refilter equals stored runner answer on real data, strips planted markers, consumes header after cue block, keeps __init__, cuts 280 -> <=200 words;
bars cut1 + full: baseline passes 11/11, each bar broken flips exactly expected; mutation of T2/N2/D2/D1/P0 thresholds makes cal FAIL.

Interpretations: N1/N3 on 43 non-RE18 ids; N2 pools models+reps per id; RE18 single-hole keeps survivor graded alone; non-RE18 hole drops the pair;
finish != STOP stripped and re-asked (counts against cap); resume cap 330 only after cap VOID; run-graders needs --usage-pct (refuses > 85);
15:30 deadline enforced in score.mjs; grader prompt checked by content sha12 dfed74d41014 (no git check: worktree guard).

Concerns (NOT exercised): runner spawn with --import file URL on this path; --env-file key reaching the runner; move-to-runs/resume;
real claude-grader.cjs launch/token/transcript lookup; quota stop relies on Gemini's `quotaId` key name (cap bounds damage otherwise);
cap exhaustion on transients writes resumable VOID, no retry. Real runner writes answer files into MAIN golden, moved to runs/ by run-bench.
