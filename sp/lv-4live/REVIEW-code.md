# REVIEW-code lv-1205 (Opus, 2026-12-05, pre-launch, lean)

**Verdict: GO.** No item would make rep 1 fail in its first minutes, lose answers silently, mis-attribute a turn, or move the tally off PREREG. Four optional hardening items below; none is required.

Run here: `node --test test/*.test.mjs` 57/57 pass; `node dry-run.mjs` end to end OK (retry on L03, H05 failed twice -> chainFailed holes, apologies/silences -> holes, tally printed every check).
Checked inputs: @google/genai 1.44.0 resolves from MAIN; MAIN dist verbalStreamFilter.js present (Dec 2); the 5 probe clips + s50k prompts.json exist; l20/health 2026-10-02 shows these 5 ids answering 5/5 on gemini-3.8-live; 82 chains, 128 played / 126 scored, every chain item has its chain's run, no chain starts with a follow-up, max 3 items / 35 s audio per chain (no goAway risk at the ~10 min session limit).

Matches originals / PREREG:
- run.mjs:158-180 event handling is line-for-line live40/l20c (outputTranscription -> outputTx with text, turnComplete/interrupted close a turn, generationComplete only after clipEnd, goAway logged, close code kept). Wait loop run.mjs:218-227 = l20c constants.
- Retry run.mjs:244-250 = l20c rule (abnormal && incomplete; 1011/1006/connect error/setup timeout all qualify); attempt-1 events relabelled `~a1`; extract.mjs:67-73 counts only the last attempt, failedTwice -> every item `chainFailed` (PREREG r2 item 4).
- extract.mjs:20-44: premature = first chunk before clipEnd (r2 item 5); first post-end >=25-word or error turn; premature-substantive with no post-end answer = hole; `/system error/i` = apology hole (r2 item 6). Same turn assembly as et10/et-extract.mjs:33-51.
- Gate gate-core.mjs:11-27: 5/5 answered, 0 abnormal, 0 x 1011; waits 1 h then 2 h; third fail -> status `not-run-service` (run.mjs:119). A probe crash (no "wrote" line) counts as a fail (conservative).
- Key: names only printed; every saved string passes `scrub` (run.mjs:125,137,178-179).
- tally-core.mjs: verdict classes, check order 1->2->3->grader-exclusion->table->cap 4, margins, safety (both sides summed vs QWEN = ruling 1), hole-in-any-arm = not acceptable, 5% of actual denominator (ruling 6), early stop >20% of scored — all as PREREG s4-7 + RULINGS.

Optional hardening (none blocks launch):
1. run.mjs:27/143 — a re-run of `--rep 1` silently overwrites `runs/lv-r1.json`. Fix: refuse if the file exists unless `--overwrite` (protects a partial rep after a crash or budget stop).
2. run.mjs:146 — only SIGINT saves; an uncaught throw mid-chain loses that chain's events (earlier chains are saved per chain, run.mjs:251). Fix: `process.on('uncaughtException', e => { save(); throw e; })`. Loud, not silent, so low priority.
3. run.mjs:232 — a server close with code 1000 mid-chain (not seen in l20c/live40) is not retried; unplayed items become `notPlayed` holes (counted, not silent). Same as l20c; leave unless it shows up.
4. Residual, not a code fix: if real 3.8 sends outputTranscription AFTER turnComplete, the trailing chunk reopens a turn (run.mjs:162) and the item waits to the 150 s cap; the text is still joined into the answer (extract.mjs:34-35). Cost = time only. Watch the first chains' `itemDone reason` — many `cap` = this.

Not covered: no real Live call made (by instruction); mock events never exercise trailing transcription, 1000 mid-chain closes, or goAway; grading/export code was not reviewed beyond the dry run.
