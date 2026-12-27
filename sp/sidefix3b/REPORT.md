# sidefix3b report: decide the coaching-card passthrough on {" not {

## RED (new tests on the previous code, copy of test file in MAIN)
 ❯ electron/llm/verbalStreamFilter.test.ts (151 tests | 1 failed) 190ms
   × SPOKEN_WORD_GUARD — the verbal stream is clamped at 200 words and never cut under it (flight s50c, 2026-09-12) > a spoken answer that OPENS on a brace literal is still clamped, for every chunk size 23ms
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
 FAIL  electron/llm/verbalStreamFilter.test.ts > SPOKEN_WORD_GUARD — the verbal stream is clamped at 200 words and 
AssertionError: expected false to be true // Object.is equality
 ❯ electron/llm/verbalStreamFilter.test.ts:674:34
 Test Files  1 failed | 1 passed (2)
      Tests  1 failed | 152 passed (153)
   Duration  57.23s (transform 1.04s, setup 0ms, collect 8.66s, tests 211ms, environment 63.75s, prepare 2.85s)

(Only the brace-literal clamp test fails; the lone-"{" and card tests pass on old code, as they are guards for the new hold logic.)
Mutation check: removing the post-loop flush makes a lone "{" stream emit "" (real emits "{"), so the lone-"{" test pins it.

## GREEN (verbalStreamFilter.test.ts + WhatToAnswerLLM.negotiationCard.test.ts)
 ✓ electron/llm/verbalStreamFilter.test.ts (151 tests) 167ms
 ✓ electron/llm/WhatToAnswerLLM.negotiationCard.test.ts (2 tests) 22ms
 Test Files  2 passed (2)
      Tests  153 passed (153)
   Duration  4.91s (transform 917ms, setup 0ms, collect 2.03s, tests 188ms, environment 4.58s, prepare 425ms)

## Full suite
 Test Files  103 passed (103)
      Tests  1097 passed | 4 skipped (1101)
(4 skipped, 0 failed)

## tsc
electron/tsconfig.json: 6 errors (same 6 as sidefix3 run: GeminiLiveRouter.ts, ipcHandlers.ts x3, KnowledgeOrchestrator x2); root tsc: 0 errors.

## Replay (build in sidefix3b/build; old == HEAD 801442d verified byte-equal, new = working tree)
row files: 9; rows: 624

== OLD (HEAD 801442d) vs NEW (+ fix): 624 replies, sizes 1,2,3,7,90,whole
replies whose raw text starts with "{": 0; replies >= 120 words after the chain (OLD): 49; replies the OLD chain cut: 0
whole-string output differs old vs new: 0
whole-string onDone record differs old vs new: 0
cue or offers report differs: 0
replies whose chunked output differs from their own whole-string output, by size:
   OLD {"1":0,"2":0,"3":0,"7":0,"90":0,"1000000":0}
   NEW {"1":0,"2":0,"3":0,"7":0,"90":0,"1000000":0}
(reply, size) pairs where old != new (text or onDone): 0, over 0 replies


## git diff --stat vs HEAD (two files)
 electron/llm/verbalStreamFilter.test.ts | 64 +++++++++++++++++++++++++++++++++
 electron/llm/verbalStreamFilter.ts      | 24 ++++++++++++-
 2 files changed, 87 insertions(+), 1 deletion(-)

## cutAtWordBudget hunk (verbalStreamFilter.ts)
~~~diff
diff --git a/electron/llm/verbalStreamFilter.ts b/electron/llm/verbalStreamFilter.ts
index 6a0b4ea..0837e5c 100644
--- a/electron/llm/verbalStreamFilter.ts
+++ b/electron/llm/verbalStreamFilter.ts
@@ -844,6 +844,8 @@ const countWords = (s: string): number => (s.match(/\S+/g) ?? []).length;
  * request. A terminator at the end of a chunk waits for the next chunk, so
  * "3.5" or "e.g." split across chunks cannot end a sentence. onDone fires
  * once, on natural end or on a cut — never when the consumer stops early.
+ * A stream that opens with {" (the start of JSON.stringify of an object) is a
+ * structured payload, not speech: it passes through whole and counts no words.
  */
 export async function* cutAtWordBudget(
     source: AsyncGenerator<string>,
@@ -898,8 +900,27 @@ export async function* cutAtWordBudget(
     // ceiling however the provider chunks the stream, and an answer that ENDS at
     // exactly the ceiling is not reported as cut — nothing was dropped.
     const ceiling = opts.ceiling ?? 2 * limit;
-    for await (const chunk of source) {
+    // A structured payload in place of speech is not words either. streamChat's knowledge
+    // short-circuit yields a coaching card ({"__negotiationCoaching":…}) that stripSpokenNotation
+    // passes through untouched; stopped here like a runaway answer, a card whose texts ran past
+    // 200 words would reach the renderer as JSON that does not parse and be shown as raw text
+    // (reproduced in WhatToAnswerLLM.negotiationCard.test.ts; none that long seen by 2026-09-30).
+    // Decided once, on {" — the start of JSON.stringify of an object, after upstream cleanup. A bare
+    // "{" is not enough: a spoken answer may open "{} is the empty dict…" and must stay clamped. So
+    // text is held while all that has arrived is blank or one "{", then processed as one chunk.
+    let decided = false;
+    let payload = false;
+    let probe = '';
+    for await (let chunk of source) {
         if (SENTINEL_CHUNK.test(chunk)) { yield chunk; continue; } // not words — leaves carry/inWord alone
+        if (!decided) {
+            const head = (probe += chunk).trimStart();
+            if (head === '' || head === '{') continue;
+            decided = true;
+            payload = head.startsWith('{"');
+            chunk = probe;
+        }
+        if (payload) { yield chunk; continue; }
         let text = carry + chunk;
         carry = '';
         while (text.length > 0) {
@@ -950,6 +971,7 @@ export async function* cutAtWordBudget(
             }
         }
     }
+    if (!decided && probe) { emitted += track(probe); yield probe; } // only blanks or a lone "{" ever arrived
     if (carry) {
         if (mode === 'stream') {
             // Same trim as the loop: the held tail cannot push the answer past the ceiling.

~~~