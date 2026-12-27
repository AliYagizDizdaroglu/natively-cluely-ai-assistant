# T2 report
Commits: 3befdbfc (types), e2d288e7 (feature).
- services/pipelineVersion.ts (new); SettingsManager.ts AppSettings.pipelineVersion; archive/setupInfo.ts NATIVELY_PIPELINE.
- main.ts: readPipelineChoice(routerModel) ~:302; AppState.pipeline (constructor ~:405); get/setPipelineStatus ~:2320; archiveSetup pipelineVersion; start-up try ~:4000.
- ipcHandlers.ts pipeline:get / pipeline:set (refuses other than 1|2); SettingsPopup.tsx row; LiveModeToggle.tsx two tooltip sentences.
Red run before code: 23 failed / 8 passed in 6 files. Examples: "expected {} to deeply equal { NATIVELY_PIPELINE: '2' }"; "expected '' to contain 'resolvePipelineVersion(process.env.NA…'"; pipelineVersion.test.ts file failed (no module); tooltip "expected 'Auto: ...' to be 'Auto: ... Running Version 1 ...'"; SettingsPopup rows absent; pipeline:get handler absent. "With neither" tooltip passed, as it must.
Mutants, all caught: env-2 refusal off (19), saved-2 fallback off (8), saved-invalid dropped (25), IPC refusal off (6), env disable off (2), row shows click not reply (2), spotterDown off (2), constructor assignment removed (1). Counts in the middle run include 1 stale test line, fixed afterwards.
After: 231/231 (15 files, incl. all main.* source-pinned tests); root tsc 0, electron 6.
Code vs brief: main.bundle1Wiring pins readRouterModel(env) to 2 calls, so the reader takes the model as a parameter; routerOn repeats the pinned expression of AppState.routerEnabled.
Not exercised: the app (no start, no window, popup size/looks in both themes), real settings.json, real IPC/preload, setPipelineVersion behaviour (source check only), ROUTER4_V2_SHA_OK false (not in PipelineCan: Version 2 would be chosen and the session would not open).
spotterDown is never set until T6.
