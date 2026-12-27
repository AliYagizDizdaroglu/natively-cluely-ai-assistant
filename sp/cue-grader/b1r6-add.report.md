# b1r6 added to the cue grader kit (ids and counts only)

Flight r6 (run folder 2026-11-04T12-59-46-b1-final, label b1-final-r6), two sources: in-app (tags b1r6-inapp.g1|g2) and the Haiku shadow (tags b1r6-haiku.g1|g2, 2 graders). Both informational like b1 and b1r2, never pooled. Backups: <name>.pre-r6.bak for each changed file.

Files changed (lines now; sha256):
- lib.mjs 163: RUN_NAMES.b1r6; parseTag accepts b1r6-inapp.g1|g2 and b1r6-haiku.g1|g2 (kind real, source haiku, 2 graders, base b1r6-haiku); ALL_TAGS +4 (now 30). 7a59e0f4ac9eb92779e639dd205f6989c512130628d5f00dd010f935e0683510
- extract.mjs 171: b1r6 uses the Router-turn join; answerGrades(b1r6) reads sp\bundle-1\flight\grade-r6\verdicts\verdicts.inapp.g1|g2.json; NEW extractHaiku() (one block per record with a cue array; empty arrays counted as empty; question = q, answer = spoken; the cues go through the SHIPPED trimCues 3x5 like a bare arm's) and haikuGrades() (verdicts.haiku55-shadow.json, one grader, same gradeOf rule). fa7401e3f9ff81826f5b4234030d5d04d271f6972570c56975c25161216be04e
- export.mjs 113: EXPECTED_REAL.b1r6 = {inapp:29, haiku:47}; the Haiku blocks are read and count-checked before any file is written; key meta carries onInappShown (key only, the blind pairs are unchanged); summary reports the pipeline-shown subset; CLI accepts b1r6. 21f870185d41a089a3e6f90507906e12744d74dbef687b2b9480ad0d3b610c73
- score-cue.mjs 242: INFO += b1r6; loadRealRun loads the haiku pair of tags; realReport prints for haiku: ALL items (blocks, graded, empty, good/weak/wrong, contested, agreement), the pipeline-shown subset, a same-ids both-arms comparison, the join to the Haiku answer grades (key prefix "b1r6-haiku:" so it cannot collide with the in-app pair keys), build facts; a missing Haiku grade file prints "not yet". 1728127b320c849ecfa26a9170cb32f143f6f8da55e69eecfa27d7434d05ae10
- cal-kit.mjs 451: tags 26 -> 30, files 15 -> 17; +1 tag-parse check; +13 checks for extractHaiku and the haiku scorer lines (known answers on a fixture, with a broken-trim mutation, refusals, "not yet"). 77b5ffcb4a29e0ad465b8d0907332778f9e4620ff5aa4f7835d231d80ab1193d
- cal-launch-grader-cue.mjs 325: plan check 26 -> 30 tags (label + count). 4f67b98074e0697231c700e94daca0960ef1e5f2cd44c42f0bd0a23804193574
Untouched: launch-grader-cue.mjs (a979e4bc...), cue-grader-dispatch.txt (e17b51bc...), trim.mjs, rubric.md, SPEC, thresholds.*, *.sha (rubric, spec, thresholds sha256 equal their frozen *.sha). CAP stays 26; sessions so far 16 of 26, so the 4 graders bring it to 20.

Join counts per arm:
- In-app: 49 cue lines / 49 fulls / 49 Router turns; 31 pipeline-shown, 18 live-shown (excluded). Joined 29, unjoined 2 (turns 1 and 2: the answer equals no judge pair answer), 13 empty, 16 gradable. Play-window check on, 0 shape-flagged.
- Haiku: 47 records, 47 with a cue array, 25 non-empty, 22 empty arrays. 6 of the 25 were over the display limit raw (a 6-word line) and are changed by the shipped trimCues (ids RH03, RH08, RH14, RE12, RH17, RH15; counts only changed, none emptied); after it 0 shape-flagged. All 25 graded.
- Haiku on the ids whose in-app answer was pipeline-shown (29 ids): blocks 29, graded 16, empty 13. The 16 graded ids are the same 16 the in-app arm grades (overlap 16, 0 in only one arm). 9 further Haiku graded blocks sit on Live-shown ids (not comparable with in-app).

Calibration (fake claude only, no network):
- cal-kit 96/102, the SAME 6 pre-existing FAIL lines as before this change (trimCues identical-builds, plants S1Q03F/cut, export/scorer/freeze "no exception", freeze K2); none new. Before: 82/88. The 14 added checks all pass.
- cal-launch 94/94 (first run 93/94: the count 26 sits twice on line 297; fixed both).

Export (real, exit 0, never overwrites):
- b1r6-inapp: 16 blocks, pairs sha12 d85d951b4c5c, file p-f2fc0af6.json
- b1r6-haiku: 25 blocks, pairs sha12 2ae4c25601e4, file p-ec074379.json
- counts {"inapp":{"blocks":29,"graded":16,"empty":13},"haiku":{"blocks":47,"graded":25,"empty":22,"onInappShown":{"blocks":29,"graded":16,"empty":13}}}

Dry runs (nothing launched):
- node launch-grader-cue.mjs b1r6-inapp.g1 --model-id claude-opus-5-5 --dry-run, exit 0: 2 graders, 16 items, cwd fresh, sessions so far 16 of 26, probe gate OK.
- node launch-grader-cue.mjs b1r6-haiku.g1 --model-id claude-opus-5-5 --dry-run, exit 0: 2 graders, 25 items, cwd fresh, sessions so far 16 of 26, probe gate OK.

Not exercised / concerns:
- The scorer's b1r6 sections do not appear in `score-cue --real` until the cue verdicts exist; they were exercised only on the calibration fixtures, not on real verdicts. The "not yet" branch for a missing Haiku grade file was exercised on the fixture (the real file exists).
- Haiku cue trimming uses MAIN's current dist trimCues. I did not run the trimCues version check (it needs git, which the brief forbids), so whether that dist equals the r6 build's trimCues is unverified; with it, 6 over-limit raw blocks changed (only a word cut, none emptied). Without trimming the export would have refused those 6 (shape check).
- The Haiku answer grades come from ONE grader; the join (adds-error, echo, cue good while the answer is wrong) rests on that single grade.
- The in-app answer grades' ids are the same roster ids as the Haiku ids; the "b1r6-haiku:" key prefix keeps the two joins apart.
- Pre-existing and unchanged: the 6 cal-kit FAIL lines; the "export/scorer no exception" guards fail before reaching their checks, so those groups were not exercised by cal-kit before or after.

## Fix round 1 (from b1r6-add.review.md)

B1 fixed. A Haiku block is now graded against the SAME question the in-app block on that id is graded against: extractHaiku takes `question` per id from the run's in-app `interview60.judge.pairs.json` (Haiku was given the identical prompt; the record's `q` is a shortened copy, 16 of 47 ids differ). It refuses a missing id and refuses a judge-pair question that does not contain the record's `q`. The brief's "use q" was wrong; the coordinator ruled this. The Haiku answer-grade join now reads `verdicts.haiku55-shadow-q.json` (graded against the corrected question; the old `verdicts.haiku55-shadow.json` is superseded). That file does not exist yet, so `score-cue --real` prints "not yet" for the Haiku answer-grade join until it does.
- The four old r6 files were moved (never overwritten) to `superseded-r6-round1\pairs` (p-ec074379.json, p-f2fc0af6.json) and `superseded-r6-round1\keyhold` (key.b1r6-haiku.json, key.b1r6-inapp.json), then re-exported.
- Re-export, exit 0: b1r6-inapp 16 blocks, pairs sha12 d85d951b4c5c (byte-identical to before), file p-f2fc0af6.json. b1r6-haiku 25 blocks, pairs sha12 d09b44b7b380 (was 2ae4c25601e4), file p-ec074379.json. counts {"inapp":{"blocks":29,"graded":16,"empty":13},"haiku":{"blocks":47,"graded":25,"empty":22,"onInappShown":{"blocks":29,"graded":16,"empty":13}}}.
- Check (ids and counts only): 25 of 25 Haiku pair questions equal the in-app judge-pair question for their id and equal the controller's `judge.pairs.haiku55-shadow-q.json` question; 16 of 16 in-app questions equal the judge pair.
- Calibration: cal-kit 98/104, the same 6 pre-existing FAIL lines, none new (Haiku group now 15 checks: +2 refusals and a known-answer check where the pair question differs from q). cal-launch 94/94.
- Dry runs, both exit 0, probe gate OK: b1r6-inapp.g1 (2 graders, 16 items, sessions so far 16 of 26); b1r6-haiku.g1 (2 graders, 25 items, sessions so far 16 of 26). `score-cue --real` exit 0.
- Files now: extract.mjs 175 d45f7f74dc984e17b2227ae79a9a7dec11e44097ed10ee27ea434a4f5a36abdf; export.mjs 112 70e55ece1b275d4b761bf34d06f711cba91c0498e69f2887b1cb8bf72d6cadcf; cal-kit.mjs 458 365b27f0fb3ae4e67ee322e00f02964c9447bf92832ae4edd33b7d7c6dcfa148. The other changed files are unchanged since the first report.

I1 (trim evidence from the review, replacing "unverified"): the trimCues region at commit b3cd1b9f equals MAIN's working-tree verbalStreamFilter.ts (region sha12 ff8d512ee3fb; whole file identical). Behaviour sha12 57078be4581b is the same for the b3cd1b9f region compiled and for MAIN's dist over 669 blocks (the 25 Haiku raw blocks plus the r1/h40d battery). The dist was built 2026-11-03 22:29:25, 3 minutes after b3cd1b9f (22:26:00); the .ts has not changed since 2026-10-25. In-app logs trimCues output (IntelligenceEngine.ts:473); the Haiku shadow logs raw stripCueBlock output, so trimming Haiku is like-for-like. 6 blocks were changed, all by cutting a 6-word line (a cut can draw G = 0, as for an in-app cut). export.mjs skips trimVersionCheck for b1r6 (EXPECTED_REAL.b1r6.high == null), so the Haiku trim has no in-code version guard; this one-time check stands in for it.

M1: the Haiku answer grades now come from the -q file (graded against the in-app question), so the shared root with B1 is gone; the join still rests on ONE grader.
M2 fixed: the stray `//` line in export.mjs is folded back into line 14.
M3 (see end of file for the Qwen addition) open: once the cue verdicts exist, the first `score-cue --real` must show the same-ids line with both = 16 and "only one arm" in-app 0, haiku 0; otherwise the onInappShown key or the in-app join drifted.

## Qwen addition (third r6 source, tags b1r6-qwen.g1|g2)

Source: local Qwen3.8-27B on r6's captured prompts, `sp\bundle-1\flight\grade-r6\interview60.answers.qwen38-q3-fair-r6.json`: 43 records (r6 captured 43 prompts, not 47), all with a cue array, 22 non-empty, 21 empty. Built EXACTLY like Haiku: extractHaiku is now a thin wrapper over `extractShadow(run, source, opts)`, which also serves qwen (extractQwen): one block per record with a cue array, the question taken per id from the in-app judge pairs with the same refusals (missing id, pair question not containing q), the shipped trimCues 3x5 applied identically, empty arrays counted empty. Answer grades (one grader) are read from `verdicts.qwen38-q3-fair-r6-q.json` with the key prefix "b1r6-qwen:"; while that file is missing the scorer prints "not yet". Backups: <name>.pre-r6qwen.bak.

Files changed (lines now; sha256):
- lib.mjs 163: parseTag accepts b1r6-(haiku|qwen).g1|g2; ALL_TAGS +2 (now 32). ce5d14b58de3e7b291985d75ac0e96fae39adb6230d7d38e1e724f31bff8abe6
- extract.mjs 181: extractShadow, extractQwen, qwenGrades. 6f55d0f8f5c26630394df981e9b91a948e0a53958cc9909c322b850a030023e3
- export.mjs 114: EXPECTED_REAL.b1r6.qwen = 43; the shadow files are written in one loop over the sources; NEW `exportReal(run, {only})` / CLI `--only qwen` writes just that source's files and leaves the in-app and Haiku files untouched (the plain export refuses because it never overwrites). ab91ca389f7f7042a799d59d1caf9554c9bae3763d1f8da7b617fb6817589136
- score-cue.mjs 248: the shadow section is one loop over haiku and qwen (haiku wording unchanged); per source: ALL items, pipeline-shown subset, same-ids with in-app, join to its answer grades; NEW three-way line "same ids, graded in ALL THREE arms" (in-app | haiku | qwen). 
 e3b7db8269b6246a7327986538f57d105e559d45d8d4a45fd2ed98bf6c0b9666
- cal-kit.mjs 474: tags 30 -> 32, files 17 -> 18, +1 tag check, +7 qwen checks (same path as haiku, extractQwen vs extractHaiku, refusal, scorer ALL-items line, own grade keys without disturbing haiku's, three-way line, "not yet"). 
 c0d259decef751d4d6fc7e3e044a1a0aa4c05d74931c0f49c2c4c21b14f0b2e6
- cal-launch-grader-cue.mjs 325: plan check 30 -> 32 tags. 2e5cb0f7054f890a4ecbb79a9581b3cd1e8d1a81e83a1ff64db245fef75ca536
Untouched: launch-grader-cue.mjs (a979e4bc...), dispatch (e17b51bc...), rubric (sha equals rubric.sha), SPEC, thresholds.*, trim.mjs. CAP stays 26.

Calibration (fake claude only): cal-kit 106/112, the same 6 pre-existing FAIL lines, none new (98/104 before this addition); cal-launch 94/94.

Export (`node export.mjs real b1r6 --only qwen`, exit 0): b1r6-qwen 22 blocks, pairs sha12 6d6ec9fba198, file p-4c985097.json. counts {"inapp":{"blocks":29,"graded":16,"empty":13},"qwen":{"blocks":43,"graded":22,"empty":21,"onInappShown":{"blocks":25,"graded":13,"empty":12}}}. The in-app and Haiku pairs and key files are byte-identical (sha256 of all four equal before and after).

Dry run (exit 0, probe gate OK): node launch-grader-cue.mjs b1r6-qwen.g1 --model-id claude-opus-5-5 --dry-run: 2 graders, 22 items, fresh cwd, sessions so far 20 of 26. Nothing launched. `score-cue --real` exit 0.

Concerns: (1) the cap: 20 of 26 sessions are already used (the in-app and Haiku graders ran after my earlier dry runs), so the two qwen graders bring it to 22; a failed attempt or retry is fine, but a re-grade of every file would not fit. (2) Only 25 of the 43 Qwen ids are on in-app pipeline-shown ids (13 of the 22 graded Qwen blocks); the other 9 graded blocks are on ids the in-app arm did not show, so the comparison with in-app rests on at most the 13 shown+graded ids, and the three-way line on their overlap with Haiku's. (3) Qwen cues were trimmed with MAIN's current dist trimCues (verified for Haiku, see I1; not re-verified for Qwen, but it is the same function): 3 blocks changed, 0 empty-line drops, 0 shape-flagged. (4) One grader on the Qwen answer grades, as for Haiku. (5) The qwen scorer sections have been exercised on fixtures only, until the cue verdicts exist.
