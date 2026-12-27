# Task 2 (+9): version switch, fallback, Settings row, notice
Read COMMON.md, INTERFACES.md, design section 4. **You own** the T2 row of INTERFACES.md, `main.ts` until your commit. This task makes the choice and shows it; nothing acts on it yet (T6 does).

**First commit, alone and early:** `preload.ts` and `electron.d.ts`: the three pipeline calls and `joinsTurn?: number` on `onLiveQuestion`. T7 waits for these types.

**Build**
1. `services/pipelineVersion.ts`, pure. `NATIVELY_PIPELINE`: unset or empty = not set; `1` or `2`; anything else throws. A `2` from the environment that cannot run also throws, naming the reason. Saved: `1`/`2`; undefined = default 1; any other value = Version 1 with `saved-invalid`; a saved 2 that cannot run = Version 1 with the reason. Reasons in the order `router-off`, `router-model`, `revive-off`.
2. `AppSettings.pipelineVersion?: 1 | 2` (SettingsManager.ts:5-17). Treat the loaded value as `unknown`: the file is hand-editable and not validated (:48-71).
3. `main.ts`: resolve inside the start-up `try` (:3956-3978) so a bad environment value exits like the others, and print `describePipeline`. AppState holds the choice (constructor, :392) and gets `getPipelineStatus` / `setPipelineVersion`. The setup info gets the version (`archiveSetup`, :2679-2708).
4. `setupInfo.ts:4-18`: add `NATIVELY_PIPELINE` to the list.
5. IPC beside `live-mode:*` (ipcHandlers.ts:2503-2510). Refuse any value but 1 or 2 there, loudly.
6. Settings row in `SettingsPopup.tsx` (after the profile row, about :331): "Version 1 / Version 2". One line under it when there is a fallback, or when the environment fixes the choice (row disabled). Read the state on mount and on window focus (:41-64) and on `pipeline-status`.
7. `LiveModeToggle.tsx:45-47`: the tooltip gets one sentence for a fallback, and one for `spotterDown` ("Version 2 is running without its question spotter; the standard checks still work"). With neither, the text is today's exactly.

**Tests, each seen failing**
- `pipelineVersion.test.ts`: a table of env (unset, empty, 1, 2, junk) x saved (undefined, 1, 2, "2", junk) x can-run (all, each reason alone).
- `setupInfo.test.ts`: the name is listed; the secret filter still holds.
- Settings row: shows, sets, reads back what main returned (not what was clicked); fallback line; disabled under env. `LiveModeToggle.test.tsx`: today's tooltip unchanged; both new sentences.
- `main.pipelineVersion.test.ts` (source check like main.liveModeLaunch.test.ts): resolved inside the refusing `try`; saved value never throws.

**Traps**
- SettingsManager throws before `app.whenReady()` (:25). `:3991` shows it is usable right after the start-up block.
- A damaged settings *file* loads as empty (:61-64): that is `default`, not `saved-invalid`. Do not invent a notice for it.
- The router and revive switches have their own readers: `routerEnabled` (:994), `readRouterModel` (:997), `turnReviveEnabled`. Use them, do not read the environment a second way.
- `main.ts` has source-pinned tests (`main.*.test.ts`, `turnFeed.latEcho.test.ts`, `interviewerTurn.revive.test.ts:73`): run them all.

**Do not touch:** the turn feed, the router session, the detector, `setLiveMode`.
