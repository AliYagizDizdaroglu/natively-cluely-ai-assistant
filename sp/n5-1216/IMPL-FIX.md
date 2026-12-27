# IMPL-FIX (n5-1216 review fixes)
- SF1: GeminiLiveRouter.ts teeStopped now set just before emit (only an emitted question stops the tee). Test: fragment report then real question.
- SF2: QuestionDetector.ts coding check runs on the pre-normalization join split at sentence ends. Tests: opener in 2nd sentence = coding; mid-sentence "write" = verbal.
- N1: a drain report now calls clearPendingMisses() (detectorOnly kept). Old test replaced by two (claimed question not counted; confirmed count survives).
- Skipped: N2 (residual), N3 (calib script, exploration), N4 (residual).
- All three new behaviours failed before the fix. Full suite: 2954 passed, 1 known failing file (interview60.prompts). tsc root 0, electron 6.
