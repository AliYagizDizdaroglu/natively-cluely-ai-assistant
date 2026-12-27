# C-REPORT
Status: DONE
Commit: fd02dc04 (fix/live-cut-marker)
Fail-before: AssertionError: expected +0 to be 1 // Object.is equality (tests a and c; b passes trivially)
Tests: npx vitest run src before 12 files / 105 pass; after 12 files / 108 pass (3 new render tests).
tsc --noEmit -p . : 0 errors before, 0 after.
Files: src/components/NativelyInterface.tsx (+5: isCutLive derived from messages, opacity-60 class, span suffix); src/components/NativelyInterface.router.test.tsx (+3 tests). answerMessages.ts untouched, stored text untouched.
Concerns: opacity-60 dims the whole Live bubble incl. copy button and metrics bar; isCutLive scans messages per bubble (O(n^2), fine for small n); not exercised in the real app (not started); suffix is an inline span after renderMessageText, may land on its own line if the text renders as a block (markdown/code).

## Round 1
Status: DONE
Commit: 203a73d8
Changes: marker is its own block <div className=mt-1>... (cut off)</div> with no leading space; dim moved from bubble root to a [data-answer-body] wrapper (cues + text + marker; class 'contents' when not cut, so layout is unchanged); copy button and metrics bar keep full opacity. Tests: a/b/c updated (dim on body, not root); new d (append while Live streaming), e (replace after append clears marker), f (no turnId never marked).
Feature-removed check (isCutLive forced false, then restored): a, c, d, e FAIL; b, f pass (as expected, they assert absence).
Counts: vitest src 105 -> 108 (round 0) -> 111 pass, 12 files; tsc 0 errors before and after.
Concerns: the 'contents' wrapper adds one DOM node to every bubble (layout-neutral); dim also covers the marker text.

## Round 2
Status: DONE_WITH_CONCERNS
Commit: 20e43a8c
Test (f) now sends a turnId-less append (pipeline, append:true, label). Whitespace: no trailing whitespace from my change in NativelyInterface.tsx (the two trailing-space lines in the file are pre-existing comments elsewhere).
Guard proof: with `msg.turnId != null &&` deleted, (f) still PASSES (15/15). Reason: a turnId-less append never gets append:true stored (keyedGate in answerMessages.ts needs a Live bubble for that turn; storedTag drops append), so the guard is unreachable by construction. A first attempt asserting the (full answer) header failed with expected +0 to be 1 for the same reason, so that assertion was removed. Not forced.
Counts: vitest src 12 files / 111 pass; tsc 0 errors.
