### Task 3: Compose the guard in `WhatToAnswerLLM` with a once-only `onCues`

**Files:**
- Modify: `electron/llm/WhatToAnswerLLM.ts` (import line 5; `generateStream` signature lines 124–139; the coding branch comment at ~226; the composition at ~295–306)
- Test: `electron/llm/WhatToAnswerLLM.cues.test.ts` (new), `electron/llm/verbalFallback.test.ts`

**Interfaces:**
- Consumes: `stripCueBlock` (Task 2).
- Produces: `generateStream(cleanedTranscript, temporalContext?, intentResult?, imagePaths?, forceFastModel?, onSuggestions?, liveTexts?, onCues?: (cues: string[]) => void)`; on the verbal paths `onCues` fires exactly once per `generateStream` (also across the fallback's second stream); the coding path never calls it; the yielded text and the `[Answer] budget:` count are prose only.

- [ ] **Step 1: Write the failing tests**

Create `electron/llm/WhatToAnswerLLM.cues.test.ts`:

```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { WhatToAnswerLLM } from './WhatToAnswerLLM';

/**
 * Cue mode (spec 2026-09-20 §4): the cue block is stripped innermost, right after the
 * model-source strip, so only prose reaches the word counter, the output and the log.
 * Prose words are chosen with no digits or notation so the later filters are inert.
 */
const PROSE = 'Ten million vectors take about thirty gigabytes. Quantizing to int eight cuts that to about seven and a half.';
const RAW = `__CUES__\n1| thirty gigabytes in float32\n2| int8, then shard\n${PROSE}`;
const words = (s: string) => (s.match(/\S+/g) ?? []).length;

function makeHelper(text: string, size = 5) {
    async function* stream(): AsyncGenerator<string> { for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size); }
    return { streamChat: vi.fn(() => stream()), streamVerbalWithGeminiFlash: vi.fn(() => stream()), getCurrentModelId: vi.fn(() => 'gemini-3.1-flash-lite') } as any;
}
async function drain(gen: AsyncGenerator<string>): Promise<string> {
    let out = '';
    for await (const c of gen) out += c;
    return out.replace(/__model_source:[^_]*__/g, '');
}
const VERBAL = { intent: 'general', confidence: 0.9, answerShape: '' } as any;
const CODING = { intent: 'coding', confidence: 0.9, answerShape: '' } as any;
const run = (helper: any, intent: any, onCues: any) =>
    new WhatToAnswerLLM(helper).generateStream('[INTERVIEWER]: How much memory?', undefined, intent, undefined, undefined, undefined, undefined, onCues);

describe('WhatToAnswerLLM cue block', () => {
    afterEach(() => vi.restoreAllMocks());

    it('verbal: the block never reaches the output, the cues arrive once, the budget line counts prose only', async () => {
        const logs: string[] = [];
        vi.spyOn(console, 'log').mockImplementation((...a: any[]) => { logs.push(a.map(String).join(' ')); });
        const onCues = vi.fn();
        const out = await drain(run(makeHelper(RAW), VERBAL, onCues));
        expect(out).not.toContain('__CUES__');
        expect(out).not.toContain('1|');
        expect(out.trim()).toBe(PROSE);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['thirty gigabytes in float32', 'int8, then shard']);
        expect(logs).toContain(`[Answer] budget: words=${words(PROSE)} cut=no allowance=no`);
    });

    it('verbal, no block: the answer is unchanged and the callback still fires once, empty', async () => {
        const onCues = vi.fn();
        const out = await drain(run(makeHelper(PROSE), VERBAL, onCues));
        expect(out.trim()).toBe(PROSE);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith([]);
    });

    it('coding: no filter chain and no cue callback — the engine never waits on it', async () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const onCues = vi.fn();
        await drain(run(makeHelper('def f():\n    return 1\n'), CODING, onCues));
        expect(onCues).not.toHaveBeenCalled();
    });
});
```

Append to `electron/llm/verbalFallback.test.ts`, inside `describe('verbal fallback redirect', ...)`:

```ts
    it('cue mode: when the primary dies before its first token, the fallback stream supplies the cues, once', async () => {
        const { helper } = makeHelper({
            streamChat: () => failsImmediately('boom'),
            verbal: () => fromChunks(['__CUES__\n1| fall', 'back cue\nfallback answer.']),
        });
        const onCues = vi.fn();
        const out = await drain(new WhatToAnswerLLM(helper).generateStream('Explain Docker layers.', undefined, VERBAL_INTENT, undefined, undefined, undefined, undefined, onCues));
        expect(out).toContain('fallback answer.');
        expect(out).not.toContain('__CUES__');
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['fallback cue']);
    });
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node node_modules/vitest/vitest.mjs run electron/llm/WhatToAnswerLLM.cues.test.ts electron/llm/verbalFallback.test.ts`
Expected: FAIL — the verbal output still contains `__CUES__`, and `onCues` is never called.

- [ ] **Step 3: Implement**

In `electron/llm/WhatToAnswerLLM.ts`:

(a) Import (line 5): add `stripCueBlock` to the named imports from `./verbalStreamFilter`.

(b) `generateStream` signature — after the `liveTexts?: string[],` parameter add:

```ts
        // Cue mode (spec 2026-09-20): called exactly once per verbal stream with the cue lines
        // the model opened with — an empty array when it emitted no block. Never called on
        // the coding path, which has no cue rule and nothing waiting on the callback. The
        // spoken text yielded by this generator never contains the block — see stripCueBlock.
        onCues?: (cues: string[]) => void,
```

(c) The composition. Replace the block from `let suggestionsSent = false;` through the `filtered` arrow (lines ~294–306) with:

```ts
                let suggestionsSent = false;
                const onSuggestionsOnce = (s: Suggestion[]) => {
                    if (suggestionsSent) return;
                    suggestionsSent = true;
                    onSuggestions?.(s);
                };
                // stripCueBlock is INNERMOST, right after the model-source strip: the cue block
                // opens the answer, and stripping it first means only prose reaches the fence
                // filter, the line filter, the word counter and the log. Same once-guard as the
                // offers: the fallback's second stream must not report a second time.
                let cuesSent = false;
                const onCuesOnce = (c: string[]) => {
                    if (cuesSent) return;
                    cuesSent = true;
                    onCues?.(c);
                };
                const filtered = (raw: AsyncGenerator<string>) =>
                    stripSpokenNotation(
                        stripSuggestionBlock(
                            filterVerbalLines(filterCodeFences(stripCueBlock(this.stripModelSentinel(raw), onCuesOnce))),
                            onSuggestionsOnce,
                        ),
                    );
```

Also update the comment block above it: after the line `// stripModelSentinel removes __model_source:X__ that LLMHelper prepends —` paragraph, add one line `// stripCueBlock (innermost after it) removes the __CUES__ block and reports the cues once.`

(d) The coding branch: leave `onSuggestions?.([]);` (line ~226) as is; do **not** add an `onCues` call. Add below it the comment:

```ts
                // The cue callback is deliberately NOT invoked here: the coding prompt has no cue
                // rule, and unlike the offers nothing waits on it — a logged empty cue line would
                // only fail the flight's cue row on a legitimate coding route.
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node node_modules/vitest/vitest.mjs run electron/llm`
Expected: PASS for the whole folder (the budget, leading-chars, live-ears and sentinel tests must stay green: the guard changes nothing for a stream without a block).

- [ ] **Step 5: Type check and commit**

Run: `node node_modules/typescript/bin/tsc -p electron/tsconfig.json --noEmit 2>&1 | grep -c "error TS"` → Expected: `6`.

```bash
git add electron/llm/WhatToAnswerLLM.ts electron/llm/WhatToAnswerLLM.cues.test.ts electron/llm/verbalFallback.test.ts
git commit -m "feat(cues): strip the block innermost and report the cues once per stream

Composed right after the model-source strip so only prose reaches the fence
filter, the line filter, the word guard and the log; the fallback's second
stream cannot report twice; the coding path never reports at all.

Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>"
```

---

