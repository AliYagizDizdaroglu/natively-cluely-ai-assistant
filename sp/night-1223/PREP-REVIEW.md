# Prep review, night 2026-12-22/23 (stress60, 3.8 Live vs 4 Live)

**READY: no.** One fix before flying (M1). M2 and M3 are readout fixes: they can be made after the runs, but before anyone reads a number.

## Must-fix

### M1. The Groq question detector has 100 requests a day; the second arm would run almost without it
- Evidence: every 429 in the last two flights says `requests per day (RPD): Limit 100, Used 100`, `try again in 14m24s`. The allowance refills at about 4 an hour.
- q4d flight: 48 ok, 28 refused. l4 flight: 45 ok, 32 refused, from 12:35 UTC (mid-run) on. Those runs had 47 questions; stress60 has 96 items.
- Tonight: s38 starts with whatever has refilled since 12:43 UTC (about 30 after 7 h). s4l starts an hour later with about 5. The arms are then not equal, and the difference falls on the later arm (4 Live).
- Smallest fix: make both arms the same. In gen-stress.mjs (launch) add `set NATIVELY_QUESTION_DETECTION_MODEL=none` to BOTH launchers, after the clearing block. By reading the code, an HTTP error returns null, the same path as a 429, so both arms run on the degraded rule from the first minute. Not run live: confirm in the first log that the calls fail and the `degraded` lines appear. Say in the report that the detector was off.
- Alternative: keep the detector and fly the arms about 24 h apart.

### M2. readout.mjs puts queued answers on the wrong question (section D)
- Evidence: `[Router] dispatch` is written when the answer QUEUE starts the turn, not when the question was heard. If a newer turn is open by then, routerWiring.answered() sets `q_at` = now and `q_src=final`. readout.mjs assigns by `q_at`.
- Synthetic log, 3 questions, 2 of them queued: readout says `missed D02 D04 | split D03`. The truth is D01, D02 and D03 answered once each (D04 was never dispatched).
- The calibration could not show this: none of the runs I checked (n5, n5-drill, n6, q4d, l4) holds one `answer queue: wait` line. Section D should produce many: the pipeline answer holds the queue for about 4-7 s.
- buildCaptureFiles (router-live/shadow files) uses the same `q_at`, so its item ids are wrong in D too. Join by turn number, not by its `id`.
- Smallest fix: on `[Main] answer queue: wait turn=N`, store the line's time minus the `gate=` of the preceding `[Main] turn: gate=` line, and use it in place of `q_at` for turn N. Re-run the synthetic case.

### M3. readout.mjs loses the decision when a turn has a duplicate router reply
- Evidence: the regex also matches `reason=dup ... shown=-` lines, and `R[turn] ??=` keeps the first line. The dup line can come first: n5-drill turn 22 has dup at 20:30:38 and the decision at 20:30:49. Two-line test: readout keeps `{reason: dup, shown: -}`.
- Effect: a question the router answered is counted as not answered by it. In 4 Live a tool reply is complete on arrival, so its dup line normally comes first. This hits B (pauses) and D, the sections of interest.
- Smallest fix: require `shown=(live|pipeline)` in that regex, as routerCapture.mjs does. Count dup and unpaired lines separately.

## Should-fix

### S1. Queued 4 Live answers are thrown away by the app, and this will look like a model failure
- Evidence: routerArbiter `early()` (tool mode only) rejects a reply whose time is before `q`. For a queued turn `q` = queue start (M2), so 4 Live's reply, given on time, is marked early. 3.8 has no such rule. By code reading, not seen live.
- Fix for tonight: none in the app (observation). Have the readout list queued turns with their dup and no-router-turn counts, and say this in the report. Fix the app glue afterwards.

### S2. The connection cut has no fixed place in the audio, and will probably land in silence
- The drill counts from meeting start. Meeting start to audio was 2.3 min (q4d) and 7.5 min (l4), so 2700 s lands at audio minute 42.7 or 37.5. F starts at 36.4. A delay over 8.6 min (probe retries may take 35) puts it in E or earlier, and the arms can differ.
- F has 62 s gaps after short questions and a new session took about 0.6 s, so the cut most likely hits an idle line and shows nothing.
- parseDrill refuses a second `router-drop`, so one cut is the limit.
- Fix: `router-drop@3000` (stays in F for delays up to 13.6 min). Have the readout print the item and the seconds from speech at the cut. Do not claim "survives a cut mid-question" unless it landed there.

### S3. "Fly without the call" has no launcher
- RUNBOOK step 1 allows it, but both launchers always set NATIVELY_I60_CALL_URL. Without the page the preflight retries until the deadline and gives up.
- Fix: also generate launch-s38-nocall.cmd and launch-s4l-nocall.cmd (same text, that line left out) with their register scripts. If one arm drops the call, both must.

### S4. A dead call tab hangs the run
- The server writes keep-alives until the page posts `/ended`. If the tab crashes, the harness waits until the 4 h task kill: no snapshot, app left open, and the second arm's gate refuses (code 21). The 120 min cap of the old player is not in playInCall.
- Fix in call/server.mjs only: if a job is running and no `/stats` came for 60 s, end it with `PLAYERR page dead`. The run then fails at once and its log can still be saved by hand.

### S5. Section B reads as "HARD by router" when the router was right
- The first half of each trap is a complete, easy question. The app's gate is 1.2 s, so for pauses of about 1.2 s or more it should send the first half as its own turn. Answering that half is correct, but `lv = some(shown=live)` flags the whole item.
- Fix: print each dispatch in order, for example `B02(2500) 1:live 2:pipeline`. Only a live second half, or a live single dispatch, is a fault.
- The blind graders have the same problem: each half is graded against the full question. Report B grades apart.
- The stimulus is two complete sentences, or a lead-in plus a question. It does not test a pause in the middle of a clause; word the report that way.

### S6. "Missed" also means "merged" or "dropped"
- A question that joins the previous turn logs `[Main] dispatch: supersede` and no new router dispatch, so readout prints it as missed.
- Fix: print per item the supersede lines, `superseded=yes`, and `dispatch: drop` with its reason.

### S7. Section E mostly tests the app, not the router
- isSmallTalk() drops small talk by its text, before any dispatch. What the router said is only in `[Router] turn=- ... reason=unpaired` lines, which readout ignores.
- Fix: count unpaired lines per section with their route.

### S8. Chrome's microphone processing
- The page asks for `audio:true`, so automatic gain is on by default and may change the Windows microphone level that the app also uses. Not measured.
- Fix: `audio:{autoGainControl:false}` in both getUserMedia calls.

### S9. Wrong camera is silent
- If no "Broadcast" camera is found the page takes the first one, and callprobe discards the server output that names it. The GPU reading would then lack eye contact.
- Fix: log FAILED in the page when the label does not match, and keep the server output in a file for the probe and both runs.

## Nit
- N1. RUNBOOK says the harness waits 45 min; the launchers set 35.
- N2. sampler.ps1: no date, no call-Chrome column (its comment promises one), and no GPU shared memory. Windows can move GPU memory to RAM instead of failing, so add the llama-server "GPU Process Memory, Shared Usage" counter.
- N3. callprobe reads GPU memory between answers, not during them, and without the app open. l4 had 2,350 MiB free with the app and Qwen4 loaded: use that as the baseline.
- N4. D gaps are 0.8 s longer than stated (silence at the end of each clip): 3.8-5.8 s. All are above the 1.2 s gate and the 2 s swap wait, and below the 8 s continuation window.
- N5. Stats fields `outKbps`/`inKbps` hold total bytes.
- N6. Launcher texts still say live40 and q4-flight.
- N7. 3.8 always flies first, so time of day and used quota always favour it. State it in the report.

## Worth adding to the morning readout
Queue waits per section; first word and full time for pipeline answers, not only the router's; answers that said "could you repeat"; rotations, skipped rotations and spoken replies per section; ear and Deepgram reconnects; Groq refusals; call fps and concealed audio per section; GPU free low per section.

## Checked and fine
- `wav:check` passes: 96 items, 52.9 min. The worktree's wav, clips and roster match the prep folder. HEAD is 59f44893 with no tracked changes. Every `electron\...` file the launchers require exists.
- Env order: the clearing block runs before the run's own values. Apart from names and log paths, the two launchers differ only in the router model. The router preflight compares the model with that setting.
- Noise in C: -32.6 dBFS against speech at -18.6, so 14 dB under. Its peaks (3,154) are far above the 200 "quiet" limit that 4 Live's session refresh needs, so C does press that weak spot. Whether the app's own voice detection still sees the speech stop was not checked.
- Pauses in B measure exactly as planned. 3 clipped samples in the whole wav.
- Full-length wav through a COPY of the call page, headless, muted, fake camera, 65 s: answer headers after 5.3 s, keep-alives arrive, no lost audio, page process 777 MB. Killing the server also closed Chrome within 4 s.
- Report, gate, capture and judge pairing do not throw on the 96-item roster (stress timeline over the l4 log).
- Task limit 4 h covers the waits plus the run, unless the 10 min idle wait lasts about 2 h.

## Not checked
The launcher guards were not executed, only read. Not run: the real camera, Broadcast, Qwen4 beside the call, any live API, the full 53 min through the call. Gemini and Deepgram quota left tonight is unknown.
