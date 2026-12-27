# BRIEF: q4-1207 lean blind grading kit (step 1)

Goal: grade answer quality of Qwen4-35B-A3B (llama.cpp) vs Qwen3.8 (Ollama) vs the app's Gemini 3.5-lite HIGH, on the same 126
questions, in ONE blind Opus grading batch, reusing the existing bq-1204 grading path as far as possible.

Folder for everything you write: C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\q4-1207\grade-kit\ (create it).
Read-only sources:
- q4-1206\harness\ : copy of the bq-1204 harness. out\b*.json = run results. export-blind.mjs, grade\run-graders.mjs (frozen grader
  prompt + Opus runner), lib\tally-core.mjs + lib\gates.mjs (computeQuality = how verdicts become acceptable/weak/wrong), data\
  (roster.json, questions.json, prompts).
- Only these blocks (LEAN = 2 natural runs per model): Qwen3.8 = out\b1.json (label "Q r1") + out\b10.json ("Q r3");
  Qwen4 = out\b2.json ("B r1") + out\b9.json ("B r3"). Use only blocks with startedAtMs >= 2026-12-06T08:39:32Z (b1..b12 there are this run).
- 3.5-lite arm: the lv-1205 study recorded the app's Gemini answers ("GEM" arm) for the same 126 items. Find them under
  ..\lv-1205\ (prep.mjs / arms.mjs / runs\ explain the format). One run only; 1 known hole (h40d R09 empty) = count as not acceptable.
  Check the item ids match the q4-1206 roster exactly; refuse loudly on any mismatch.

Build:
1. export-lean.mjs: writes blinded pairs files in the SAME format run-graders.mjs consumes (one file per arm x roster = 5 arms x 3
   rosters = 15 files), random 6-hex tags as arm names, mapping in grade-kit\blind\KEY.json (outside the grader's folder), seeded
   shuffled grading order. Same spoken text the bq-1204 export used (the "spoken" field after the app's filter chain; GEM = whatever
   lv-1205 graded). No calibration copies needed.
2. A runner invocation of the EXISTING run-graders.mjs pointed at grade-kit (copy it into grade-kit unchanged except paths if it has
   hard-coded roots; do NOT change the grader prompt; keep --setting-sources project,local, Opus, one at a time).
3. tally-lean.mjs: per arm and per roster: acceptable / weak / wrong / hole counts using the SAME classification as
   tally-core computeQuality; Qwen4 vs Qwen3.8 paired difference (mean over the 2 runs) with the run-to-run noise of each model
   (|r1 - r3| per model) printed next to it; wrong answers per arm. Numbers only.
Tests first (node --test, in grade-kit\test\): export (counts, tags unique, KEY outside grader folder, refuses on id mismatch, hole
handling) and tally (known verdict fixtures -> known counts). Show each test fails before the code exists. Then run export-lean.mjs
for real and a dry check of the runner (do NOT start real graders; the controller starts them).

Rules: never print answer text, prompts, keys or tokens (counts, ids, file names only). No network calls except none - you do not
call any model. Do not modify q4-1206, bq-1204 or lv-1205 files. No subagents.
Report: write grade-kit\REPORT-kit.md (what you built, test counts, how to run graders + tally, any concerns) and reply with
status (DONE / DONE_WITH_CONCERNS / BLOCKED), file list, test summary, exact commands to start graders and tally.
