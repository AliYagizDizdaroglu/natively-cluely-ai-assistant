# REPORT-G: Live-fragment drop on STT-final turn dispatch
Branch fix/b1-1120-frag, commit 40bee16026ec7ca909b77c799324afbe394d09dc (base fad834c8). Not pushed.

## Change
- turnDispatch.ts: exported dropsAsLiveFragment(d) = source==='live' && !followUp && isFragment(question) && !(turnDispatch===true && textFromLive===false); turnDispatchInput adds textFromLive: d.fromLive.
- interviewerTurn.ts: supersede decision gains fromLive (from the same textOf()).
- main.ts: DetectionInput.textFromLive?; dispatchDetection line uses dropsAsLiveFragment(d); log line unchanged.
- One existing test literal (supersede decision) gained fromLive: false (tsc).

## Red -> green
Before implementation: 10 new tests failed (7 predicate, 2 turnDispatchInput, 1 supersede fromLive). The machine test "3-word final + Live mark dispatches fromLive:false" passed already (machine was correct; the defect was in main.ts's label check). After: all pass.

## Gates
- vitest full: 2286 passed, 80 skipped, 0 failed tests; 1 file failed to load: interview60.prompts.test.ts (dist-electron not built; pre-existing, not fixed).
- tsc root: 0 errors. tsc electron: 6 errors, unchanged (GeminiLiveRouter 127, ipcHandlers 3491 x3, KnowledgeOrchestrator 349/351). A transient 7th (my test literal) was fixed.

## States and coverage
- live+turnDispatch+finals text 3 words -> kept: predicate test 1.
- live+turnDispatch+Live text -> dropped: test 2; textFromLive unset -> dropped: test 4.
- live mark (no turnDispatch) -> dropped: test 3. whisper short, live 4+, follow-up: tests 5-7.
- turnDispatchInput dispatch false/true and supersede false/true: tests.
- machine: dispatch fromLive false with Live mark first; supersede over finals fromLive false.
Not exercised: main.ts wiring end to end (no live run; only type-checked), supersede with Live-only text in the machine itself (covered only via turnDispatchInput literal).
