# Add flight r6 (in-app + Haiku shadow) to the cue grader kit

Context: the user's rule "grade a feature's own output" (2026-10-02): cue blocks are graded for CONTENT by the frozen cue-grader
kit in `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\cue-grader\` (SPEC-cue-grader.md, rubric.md frozen by rubric.sha, two
pinned Opus graders per file). Flights b1 and b1r2 were added before; the b1r2 addition is the template — read
`b1r2-add.report.md` and `b1-add.report.md` first, and do the same for r6, with ONE new element: a Haiku shadow source.

The user asked (verbatim): "lets only grade the latest cues both from haiku and main path". Only r6. No r3/r4.

## Inputs
- r6 run folder: `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant\electron\test\golden\interview60.runs\2026-11-04T12-59-46-b1-final`
  (label b1-final-r6; read-only — never write into it).
- r6 in-app answer grades (for the join, as b1r2 used grade-r2): `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bundle-1\flight\grade-r6\verdicts\verdicts.inapp.g1.json` / `.g2.json`.
- Haiku shadow answers (one record per roster id, fields id,q,level,topic,model,spoken,offers,cues,words,...; `cues` is the
  parsed cue-line array produced by the app's built `stripCueBlock`; 25 of 47 records carry cues):
  `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\bundle-1\flight\grade-r6\haiku\interview60.answers.haiku55-shadow.json`
- Haiku answer grades (one grader): `...\grade-r6\verdicts\verdicts.haiku55-shadow.json`.

## Required
1. New run names / tags, informational like b1 and b1r2 (never pooled): `b1r6-inapp.g1|g2` (in-app, same join and exclusions as
   b1r2: Live-shown answers carry no cues and are excluded) and `b1r6-haiku.g1|g2` (Haiku shadow: one cue block per record with a
   non-empty `cues` array; the "answer" the grader sees beside the block is that record's `spoken` text and its question `q`,
   exactly in the shape the kit's pairs already use for an in-app block). Empty-cue records are counted (empty) like the kit counts them.
   Report for Haiku both the all-items count and the subset whose in-app answer was pipeline-shown (so the two arms can be compared on the same ids).
2. The scorer (`score-cue.mjs`) reports both r6 arms side by side: blocks, graded, empty, and the rubric's per-block classes;
   joins Haiku blocks to `verdicts.haiku55-shadow.json` the way b1r2 joins in-app blocks to its answer grades.
3. Keep frozen: rubric.md, SPEC, thresholds.*, *.sha, the dispatch text, `launch-grader-cue.mjs` (do not change it unless the
   new tags cannot be launched otherwise; if you must, say exactly why). CAP stays 26 (16 records used; this needs 4 graders, probes
   already recorded by this launcher's sha if it is unchanged).
4. Calibrate exactly as b1r2 did: `cal-kit.mjs` (expect the SAME 6 pre-existing FAIL lines and no new ones; update its tag/file
   counts) and `cal-launch-grader-cue.mjs` (all pass; update hard-coded counts). Fake claude only (CUE_CAL_FAKE=1 seams); no real
   model call, no network.
5. Run the real export for both r6 arms (exit 0; it never overwrites), then the dry runs
   `node launch-grader-cue.mjs b1r6-inapp.g1 --model-id claude-opus-5-5 --dry-run` and the same for `b1r6-haiku.g1`; quote them.
   Do NOT launch any real grader.
6. Never print or quote answer or cue TEXT in your report or console summaries (ids and counts only). Never read .env or keys. Do not
   touch MAIN's checkout, do not run git, do not start the app or scheduled tasks. Back up every changed file as `<name>.pre-r6.bak`.
7. Write `C:\Users\sotka\OneDrive\Masaüstü\natively-lab\sp\cue-grader\b1r6-add.report.md` in the shape of b1r2-add.report.md
   (files changed with line counts + sha256, untouched files, join counts per arm, cal results, export lines, dry-run lines, concerns).
   Do not dispatch subagents.

Return only: status, cal result lines, export counts per arm, dry-run lines, concerns.
