# Review: tools 3, 6, 7 (eq-b4-cal.mjs, window-eq.mjs, night-gates.ps1)

Reviewer: fresh Opus, 2026-10-05 ~17:35 TST. Requirements: AMENDMENT-A3 (final list items 3, 6, 7; A3.1a, A3.2 m14,
A3.7 P4/P5) over AMENDMENT-A2 (A2.9, A2.10 P4/P5); A3 wins. Input from the coordinator: A3-RECHECK.md I1/I2.
Code under test: MAIN 355ad0a (read only; MAIN's pre-existing dirty files untouched). No model call, no app start, no
subagent. No captured prompt, key or log content was printed: every run printed ids, counts and verdict lines only.
The machine's power and update settings were only read.

| tool | sha256 (as reviewed) | SPEC | QUALITY |
|---|---|---|---|
| `eq-b4-cal.mjs` | `ab5c37ec…07b5d` | **PASS** ((f) pending the smoke, by design) | **CHANGES** (2 Important) |
| `window-eq.mjs` | `e93cb89a…877aa` | **PASS** | **APPROVE** (2 Minor) |
| `night-gates.ps1` | `88750f8a…7df04b4` | **PASS** (the `power` departure ruled acceptable, see N-I1) | **CHANGES** (1 Important) |

**Re-runs.** I copied each tool and driver byte-identical (shas above) to my scratchpad and ran them there, so E's cal
files are untouched.
- eq-b4-cal: `CALIBRATION PASSED (a-e2, g, h, m1, r, w; f pending the smoke)`, every line the same as `eq-b4-cal.cal.txt`.
- window-eq: `CALIBRATION PASSED (24 cases x 2 time zones, identical)`; getTimezoneOffset was -180, then 0 under `TZ=UTC`.
- night-gates: `CALIBRATION PASSED`; BOM present, ParseFile 0, read-only scan 0, all 7 mutants FLIPPED; the real
  reading was `NIGHT GATES OK` at 19:30, 21:00 and 01:00.

---

## (3) eq-b4-cal.mjs: SPEC PASS, QUALITY CHANGES

**Spec compliance (A3.1a).**
- Usage: `<run-dir> --g <ids>`, and `--g ''` means none. Output is ids and counts only.
- The copy goes to `E\b4cal-tmp` and is deleted on exit, including after a refusal (l. 32-34, 101-103).
- `splitEarlierQuestion`/`withEarlierQuestion` are imported from MAIN's `earlierQuestionArm.mjs` (l. 27-28).
- TRANSCRIPT strings and their three-way split are exact (l. 97-100).
- BLOCK applies the four conditions as written, with `+ 2` (l. 61-67).
- Cal (a)-(e) reproduce. A2.10's `B4CAL non-G …` line is superseded by A3's TRANSCRIPT/BLOCK lines (A3-RECHECK m5b
  agrees).

**(a) What BLOCK catches.** I ran these on a copy of the cuesmoke folder: X = S1Q01F, Y = S1Q02 (non-G), synthetic block,
real tool. Script: `scratchpad\rv\b4-mut.mjs`.

| defect | reading | caught? |
|---|---|---|
| wrong parent text, well-formed (R1) | TRANSCRIPT OK, BLOCK OK, exit 0 | **no**, by design: parent correctness is 5b's and the reader's, not a byte rule |
| wrong label, one character changed (R2) | BLOCK FAIL X | yes |
| block at the very start, before the other context parts (R3) | BLOCK FAIL X | yes |
| block inside the transcript part (R4) | TRANSCRIPT DIFF X + BLOCK FAIL X | yes |
| trailing separator `\n` (cal d), `\n\n\n` (R5), none (R6) | BLOCK FAIL X | yes |
| two-line parent (R9); two blocks (cal h) | BLOCK FAIL X | yes |
| **leading** separator `\n` (R7) or `\n\n\n` (R8) before the block | TRANSCRIPT OK, BLOCK OK | **no** (see B-m3) |
| well-formed (R12) or malformed (R13) block in a **non-G** id | TRANSCRIPT OK, BLOCK OK 1/1, exit 0 | **no** (B-I1) |

Every catch above comes from `splitEarlierQuestion` returning null. The tool's other three clauses add nothing on these
cases: mutant M3 (BLOCK = "split non-null" only) gives identical readings on b, R1, R5, R7 and R9.

**Is (f) runnable as soon as the smoke dir exists?** Yes, but only half of it.
- The driver checks `E\smoke-run-tmp\interview60.prompts.json` with `existsSync` and compares its keys with a
  hard-coded five (`eq-b4-cal.cal.mjs:142-155`).
- It does not read `verify-smoke-prompts.mjs`'s OK ids. That script does not exist yet: nothing in L matches
  `verify-smoke-prompts*` or `smoke-rundir*`.
- (f) has no negative control.
- Running (f) means re-running the whole driver (≈ 20 s). That rewrites `eq-b4-cal.cal.txt`, so its sha changes.
- It must run inside step 4-5's window, before the dir is deleted. See B-m4.

**Coordinator's question (A3-RECHECK I1): what flips today.**
- Today's (c), (e) and (e2) flip, because they are already built the way I1 proposes.
  - `flipOneChar` (`eq-b4-cal.cal.mjs:36-49`) upper-cases the first lowercase letter of the first **non-final**
    `[INTERVIEWER|ME|ASSISTANT]` line.
  - `cleanText` lower-cases every role (`transcriptCleaner.ts:31`, applied per turn at `:87`), so the round trip
    cannot reproduce the flipped letter.
  - Re-run: (c) → `TRANSCRIPT DIFF S1Q01F` (exit 1); (e) → `TRANSCRIPT UNCALIBRATED 1` (exit 3).
- I1's blind spots, confirmed:
  - R10, a lowercase-for-lowercase swap in a non-final line → `TRANSCRIPT OK 19/19`.
  - R11, an uppercase flip in the last (pinned) line → `TRANSCRIPT OK 19/19`.
- A further point I1 did not state: **the strip step does not affect TRANSCRIPT at all.** Mutant M1 removes the strip
  (l. 77) and still reads (b) OK and (c) DIFF S1Q01F, the same as the real tool.
  - Cause: the builder copies everything up to and including the marker verbatim (`followup-replay-build.mjs:62`, then
    `before + rebuiltBlock + after` at l. 95).
  - So for a G id, TRANSCRIPT says only that the transcript part is a fixed point of the renderer. Everything about the
    block is BLOCK's job.
- What must change: B-I2 below (two cases plus the wording).

**My mutants that flip:**
- M2: the classifier counts every failure as non-G (`const nonG = failedIds;`, l. 97). Case (c) then reads
  `TRANSCRIPT UNCALIBRATED 1` (exit 3) instead of `TRANSCRIPT DIFF S1Q01F` (exit 1). **FLIPPED.**
- M1 and M3 do not flip. That is the point of the analysis above, not a cal failure.

### Critical
None.

### Important

**B-I1. A LABEL outside `--g` passes silently. This matters at the pre-arming smoke gate, and it is A3-RECHECK I2(c).**
- The BLOCK loop looks only at `--g` ids (l. 58-69).
- R12 (well-formed block in non-G Y) and R13 (malformed block in Y) both read `TRANSCRIPT OK 19/19 / BLOCK OK 1/1`,
  exit 0. TRANSCRIPT cannot see a block, because it sits in the verbatim-copied `before`.
- At step 5(i) (`--g S1Q04F,S1Q06F`), a block leaking into S1Q04, S1Q06 or WHY would read OK and the flight would arm.
- After the hour with `--g <G_twin>`, BLOCK cannot fire at all, since G_twin is pre-filtered by `split !== null`.

*Fix* (eq-b4-cal.mjs):
- After l. 69 add:
  `const outside = ids.filter((id) => !G.includes(id) && PROMPTS[id].user.includes(LABEL));`
- Print a separate line `LABEL OUTSIDE --g <ids>` (or `LABEL OUTSIDE --g NONE`). Exit 1 when it is non-empty: change
  l. 107 to `if (transcript.startsWith('TRANSCRIPT DIFF') || blockFail.length || outside.length) exitCode = 1;`.
- Keep it a separate line rather than folding it into `BLOCK FAIL`, because the verdict mapping differs:
  - a malformed LABEL in G \ G_twin is 5d (A3.1a);
  - a well-formed LABEL outside G is a 1(e) question.
  - The amendment that adopts A3-RECHECK I2 maps the line. For the smoke gate, any id on it = b4 not met = no flight.
- Cal: add R12 → `LABEL OUTSIDE --g S1Q02` (exit 1) and R13 → the same.
- Cal (a) stays `NONE`: cuesmoke is cue-era and carries no LABEL.
- If an amendment instead adopts A3-RECHECK I2's `--g {all LABEL ids}` for the post-hour call, the line still guards
  the smoke gate.

**B-I2. TRANSCRIPT claims more than it checks, and two blind-spot cases are missing (A3-RECHECK I1, refined by M1).**
- The header says TRANSCRIPT strips the block and then runs the builder (l. 7-10). The report says it "proves the
  no-block twins would send flag-off bytes" (l. 2).
- Measured: TRANSCRIPT is a renderer fixed-point check on the transcript part only. It is blind to the strip (M1), to
  lowercase swaps (R10) and to the pinned line (R11).
- The real flag-off guarantee for the part before the marker is the code itself, plus BLOCK:
  - `WhatToAnswerLLM.ts:234-238` pushes the block as the last part and joins with `\n\n`;
  - `cleanedTranscript` is a separate argument (`:206`, `:249`).

*Fix:*
- (1) Reword l. 2 and l. 7-10: "TRANSCRIPT: every transcript part is a fixed point of the app's renderer
  (`prepareTranscriptForWhatToAnswer` + `pinSettledQuestion`); bytes before the marker, the block included, are copied
  by the builder and not checked by it; a renderer-producible change is invisible."
- (2) Add to the driver, as printed known-blind cases that must read OK:
  - (c′) the R10 lowercase swap in X's non-final line → `TRANSCRIPT OK n/n`;
  - (c″) the R11 last-line flip → `TRANSCRIPT OK n/n`.
- (3) Name the same limit in the report and in the §9 sentence of the next amendment, beside the before-marker limit.
- No code change to the check itself: nothing better can run tonight without a flag-off twin capture.

### Minor

- **B-m1. Three of BLOCK's four clauses are tautological once the split is non-null.**
  - "No LABEL left", the round trip and `+ 2` follow from `splitEarlierQuestion`'s construction (`removed =
    user.slice(first, mi)`, `block = removed.slice(0, -2)`).
  - M3 confirms it: dropping all three changes no reading. The round trip has power only if
    `INTERVIEWER JUST SAID:\n` occurs before the label.
  - Cal (m1) (`+ 3`) proves that the line executes, not that it discriminates.
  - Fix: say so in the report (l. 38 of tools-367-report.md). No code change.
- **B-m2. A G DIFF is masked by a non-G failure.**
  - R14 (flip in X and in Y) reads `TRANSCRIPT UNCALIBRATED 1` and never names X. That is spec-literal (A3.1a).
  - But after the hour UNCALIBRATED is "reported only", so a G_twin DIFF would never be seen.
  - Fix: when `nonG.length && failedIds.some((id) => G.includes(id))`, also print `TRANSCRIPT G ALSO FAILING <ids>`
    (informational; A3's strings unchanged). Insert after l. 100.
- **B-m3. The leading separator is unchecked (R7, R8).**
  - It is correct by construction: `contextParts.join('\n\n')` (`WhatToAnswerLLM.ts:238`), and the earlier parts end in
    `>` or `"` (`:219-229`). A3 names the before-marker limit.
  - Optional fifth clause at l. 66:
    `&& (first === 0 || (user.slice(first - 2, first) === '\n\n' && user[first - 3] !== '\n'))`.
    It needs `first = user.indexOf(LABEL)`. Add cal cases R7 and R8 → BLOCK FAIL.
- **B-m4. Cal (f) is half-built.**
  - It compares with a hard-coded list (`eq-b4-cal.cal.mjs:150`), not with `verify-smoke-prompts.mjs`'s OK ids, and it
    has no flip case.
  - Fix:
    - accept `--smoke-ok <ids>` (pasted from verify-smoke-prompts' five OK lines) and require three-way equality;
    - add a negative: the keys compared against the list with WHY removed must read FAIL.
  - Record the post-(f) `eq-b4-cal.cal.txt` sha in `instruments.sha256.txt`, since re-running rewrites the file.
- **B-m5. A crash and a FAIL share an exit code.**
  - A missing dist module or an I/O error throws (l. 25-28 run before argument parsing). Node then exits 1 with a stack
    trace, the same code as DIFF/BLOCK FAIL.
  - This fails closed, but a crash can be recorded as 5d.
  - Fix: wrap l. 25-28 and the body in `try { … } catch (e) { refuse(e.message) }` (exit 2).
- **B-m6. An inherited `REPLAY_BREAK=1` turns every id into a mismatch.**
  - If the variable is left over from final-list step 1's break calibration, every id reads as a mismatch, giving
    `TRANSCRIPT UNCALIBRATED 19`: a false "no flight".
  - Fix: at l. 82, `const env = { ...process.env }; delete env.REPLAY_BREAK;` and pass `env` to `spawnSync`. Or refuse
    when it is set.

---

## (6) window-eq.mjs: SPEC PASS, QUALITY APPROVE

**Spec compliance.**
- Bounds: `LO = 16:30:00.000Z`, `HI = 22:30:00.000Z`, both inclusive (l. 15-16, 58). That is A3.2 m14 exactly: 01:30:00
  is in and 01:30:00.001 is out (cases 5 and 6).
- Lines: the IN, OUT and UNREADABLE strings and exit codes 0/3/4/2 match A2.10 P4 verbatim.
- The fixed +03:00 offset uses only UTC getters (l. 42-45).
- The cal covers every A2 and A3 case, with s50m (non-holdout).

**(b) +03:00 against DST.**
- This machine: `Get-TimeZone` = `Turkey Standard Time`, `(UTC+03:00) Istanbul`, BaseUtcOffset 03:00.
- Windows reports `SupportsDaylightSavingTime True` only because it keeps historical rules, the last of which ended in
  2016. `GetUtcOffset` reads `03:00:00` at both 2026-10-05 21:00 and 2026-10-06 01:30. Turkey has kept a permanent +03
  since 2016-09-07.
- The tool never reads the machine zone. My mutant W1 (local getters) **FLIPPED** 14 cases, but only in the `TZ=UTC`
  pass. That proves the second pass is what catches TZ dependence (A3 I4d).
- **Malformed inputs:**
  - Refused (exit 4): Feb 30, 24:00, no zone, 4 fraction digits, junk (all in cal), a lowercase `z` and `+03:60` (my
    probes).
  - Accepted: `+00:00`, read as the same instant.
- **My other mutants:**
  - W2, lenient `Date.parse`: FLIPPED 4 cases.
  - W3, window judged on the HH:MM wall clock with the date ignored: FLIPPED 4 cases.

### Critical / Important
None.

### Minor
- **W-m1. A wrong run-dir path reads UNREADABLE (exit 4), the same as a timeline without `startedAt`.**
  - Probe: `node window-eq.mjs C:\no\such\dir` → `WINDOW-EQ UNREADABLE … - cannot PASS`, exit 4.
  - Under A3.2 m2 that line means "the hour cannot PASS", so a typo can be recorded as a verdict.
  - Fix at l. 50-52: `if (!fs.existsSync(argv[0]) || !fs.statSync(argv[0]).isDirectory()) usage();`. A missing or
    corrupt timeline inside an existing dir stays UNREADABLE.
  - Cal: no such dir → usage, exit 2.
- **W-m2. The three mutant checks were appended to `window-eq.cal.txt` by hand.**
  - Re-running the driver overwrites the file and drops them.
  - Fix: move them into `window-eq.cal.mjs` (the pattern of `night-gates.cal.mjs:144-165`) and add W1, the
    local-getters mutant, which is the one that proves the `TZ=UTC` pass bites.

---

## (7) night-gates.ps1: SPEC PASS (departure ruled), QUALITY CHANGES

**Spec compliance.**
- Lines `NIGHT <gate>: OK|FAIL <reading>`, `NIGHT GATES OK` (exit 0) and `NIGHT GATES FAILED (<n>): <names>` (exit 1).
- A bad `-At` or a bad fake exits 2 with no gate lines.
- UTF-8 BOM present, ParseFile 0, every `powercfg` call is `/q`.
- `updates` is wrap-aware and inclusive, with the pause strictly `>` At+5h (cases 13/13a).
- A3 m13: a missing ActiveHours value FAILs unless the pause covers (cases 11, 12, 12a). RebootRequired-only FAILs
  (case 6).
- All of A2.10's cases and A3.7's three new cases are present. Final list item 7's known answers all hold.
- `-At` binds to `$AtText` by PowerShell's unique-prefix match (l. 23). This works and is calibrated, since every cal
  call passes `-At`.

**(c) Ruling on the `power` departure** (A2 literal: "no battery, or BatteryStatus 2"; the tool also accepts 3, 6, 7, 8,
9 and 11 when `GetSystemPowerStatus` reads ACLineStatus = 1, l. 141-147).
- **It keeps the gate's intent.** The added states pass only when the OS's own AC-adapter flag reads online.
  - The battery-only states always FAIL: 1, 4, 5 and 10 (cases 4e and 4f, my run).
  - The ambiguous states 3 and 11 FAIL when the line is offline or unknown (case 4c; my C3: `[11]` with AC unknown →
    FAIL).
  - Real machine tonight: status 2, AC online, charge 55 %.
- **The departure cannot let a battery-only state pass. Two paths kept from A2's literal rule can (N-I1).**
- **The departure must be named.** It changes registered contract text. Record it as a ruled departure in the next
  amendment, or in `ARMING-flight-eq.md` beside the night-gate lines, with this ruling.

**The update pause rule.**
- `PauseUpdatesExpiryTime > At+5h` uses `TryParse … AssumeUniversal` with a strict `>`. Both boundary cases are
  calibrated and my C5 (an unparseable expiry) FAILs.
- Machine: `PauseUpdatesExpiryTime`, `PauseQualityUpdatesEndTime` and `PauseFeatureUpdatesEndTime` all read
  2026-10-14T13:41:25Z. `UpdatePolicy\Settings` has `PausedQualityStatus = 1` and `PausedFeatureStatus = 1`, so the
  pause is effective.
- The active hours 15→6 also cover on their own. **Tonight passes on either leg.**

**A registry-read gate missing a policy override that would reboot tonight?**
- **None found on this machine.** I read these:
  - `HKLM\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU`: `NoAutoUpdate = 1`, `AUOptions = 2` (notify before
    download). Both lower the reboot risk.
  - No `SetActiveHours`, deadline, `SetDisablePauseUXAccess` or `AlwaysAutoRebootAtScheduledTime` value.
  - No `PolicyManager\current\device\Update` key (MDM); no `Policies\Microsoft\Power` key.
- Extra pending-reboot flags all absent: CBS `RebootInProgress` and `PackagesPending`, WU `PostRebootReporting`,
  `Updates\UpdateExeVolatile`.
- `powercfg /a`: S3 only, no S0 Low Power Idle (Modern Standby), so the display timeout cannot sleep the machine (AC 0
  anyway).
- STANDBYIDLE and HIBERNATEIDLE are also 0 on DC.
- The gate would miss such a policy if one appeared before T (N-m3).

**My mutants:**
- N-M1, wrap-awareness broken (`foreach ($dayOff in 0)`, l. 120): case 9 (18→6 at 01:00 on the 6th) flips OK →
  FAIL updates. **FLIPPED.**
- N-M2, missing active hours treated as covering (l. 159): case 11 flips FAIL → OK. **FLIPPED.**
- N-M3, `Read-AcSetting` takes the Minimum hex: **does not flip** on the real machine (N-m1).
- N-M4, a misspelt WU RebootRequired path: **does not flip** on the real machine (N-m1).

### Critical
None.

### Important

**N-I1. Two A2-literal `power` paths pass a battery-only machine.**
- Measured with fakes on the real script:
  - C1: battery list empty (a `Get-CimInstance Win32_Battery` failure is swallowed by `-ErrorAction SilentlyContinue`,
    l. 71) with **AC offline** → `NIGHT power: OK no battery`, `NIGHT GATES OK`, exit 0.
  - C2: `[2]` with **AC offline** → OK (l. 144 ignores the line).
- On this laptop a transient WMI failure would turn the gate into a no-op.
- Fix (stricter than A2, so admissible; tested on a copy, `scratchpad\rv\ng-fix2.mjs`):
  - l. 139: `if ($bats.Count -eq 0) { Emit-Gate 'power' ($rd.acLine -eq $true) ('no battery, AC line ' + $acTxt) }`
  - l. 144: `if ($b -eq 2 -and $rd.acLine -eq $true) { continue }`
- Fixed copy: none+offline, none+unknown, `[2]`+offline and `[2]`+unknown all FAIL. none+online, `[2]`, `[3]` and `[6]`
  online all OK. `[1]` and `[5]` online FAIL. The real machine still reads `NIGHT GATES OK`.
- Cal update:
  - case 4a becomes no battery + `acLine: true` → OK;
  - add C1 → FAIL power, C2 → FAIL power, no battery + `acLine: null` → FAIL power;
  - the existing `power` mutant anchor (l. 145) is unchanged.

### Minor

- **N-m1. The real-reading layer is never calibrated against a positive.**
  - Every fake bypasses `Read-Real`, `Read-AcSetting`, `Read-AcLine` and the registry paths.
  - N-M3 and N-M4 change nothing on this machine, because the values happen to be benign: AC = DC = Minimum = 0, and
    no RebootRequired key.
  - I read the raw `powercfg /q` output. It has 5 hexes in the order min, max, increment, AC, DC, so `Count - 2` is AC
    and the code is right by inspection, but no test proves it.
  - Fix:
    - (1) l. 52: require exactly 5 hexes and take `$hexes[3]`, else `$null` (which FAILs);
    - (2) factor the parse into `Get-AcFromPowercfgText([string]$raw)` with a calibration-only `-PowercfgTextFile`
      switch, and add a cal case feeding a saved `/q` text with AC edited to `0x00000384` → FAIL standby-ac. This uses
      no settings change.
    - (3) l. 79-80: FAIL `reboot` as "unreadable" when the parent keys (`…\Component Based Servicing`,
      `…\WindowsUpdate\Auto Update`) are absent. Both exist here, so a path typo becomes a FAIL.
- **N-m2. The pause is read from one value.**
  - Fix at l. 166-174: use the minimum of `PauseUpdatesExpiryTime`, `PauseQualityUpdatesEndTime` and
    `PauseFeatureUpdatesEndTime` (whichever are present). Print `PausedQualityStatus` from
    `HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UpdatePolicy\Settings`.
  - All three values are equal tonight, so the reading does not change.
- **N-m3. Policy overrides are not read.**
  - Add one printed line `NIGHT policy: <values>` listing `Policies\…\WindowsUpdate` and `\AU` values and whether
    `PolicyManager\current\device\Update` exists.
  - FAIL `updates` if any of `SetActiveHours`, `ActiveHoursStart/End` (policy), `ConfigureDeadlineForQualityUpdates`,
    `ConfigureDeadlineForFeatureUpdates`, `SetComplianceDeadline`, `SetDisablePauseUXAccess` or
    `AlwaysAutoRebootAtScheduledTime` is present. These are the values that make the UX active hours or the pause lie.
  - None is present tonight, so the reading does not change.
- **N-m4. Rename the parameter.** `[string]$AtText` should be `[string]$At` (l. 23). Prefix binding breaks if any
  future parameter starts with "At".
- **N-m5. The `-FakeJson` key schema is defined only in the script header (l. 17-20).** The report says so. Fine as is;
  quote it in the instruments note.

---

## Not covered

- Cal (f) and the blocking gate `eq-b4-cal.mjs E\smoke-run-tmp --g S1Q04F,S1Q06F`: the smoke dir and
  `verify-smoke-prompts.mjs` do not exist yet. Whether the c2 builder reproduces the current-shape smoke captures is
  unknown until then.
- The `UpdateOrchestrator` scheduled tasks: as this user, `Get-ScheduledTask -TaskPath
  '\Microsoft\Windows\UpdateOrchestrator\'` returns "No MSFT_ScheduledTask objects found", so a USO reboot schedule was
  not read. RebootRequired, CBS and the other pending flags are absent and updates are paused by UX and by policy, so no
  reboot source was found.
- `TZ` under the scheduled-task environment: window-eq does not depend on it, as W1 proves.
- Reboot sources outside Windows Update (OEM updaters) and a lid close (LIDACTION did not read via the alias here) are
  not gated by A2 and were not examined.
- Night-gates reads the machine at guard time only. A later AC loss is `power-events.ps1`'s job (rule 1(k)).
- My R/M/W/N runs used fakes and copies. None touched E's cal files, MAIN or any setting.

Scripts (scratchpad, throwaway): `rv\b4-mut.mjs`, `rv\w-mut.mjs`, `rv\ng-mut.mjs`, `rv\ng-fix2.mjs`.
