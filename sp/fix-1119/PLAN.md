# Fix day 2026-11-19 — Implementation Plan (A, B, F, G1)

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development (or superpowers:executing-plans) to run this
> plan task by task. Steps use checkbox (`- [ ]`) syntax. Spec: `natively-lab\sp\fix-1119\SPEC.md` (read it first).

**Goal:** a hedge winner that dies mid-answer is re-asked once and the reader ends with ONE complete answer (A); the hedge names a
loser's error (B); the interview60 scorer stops stealing RH15's answer for RH02 (F); the G1 replay pin stops failing on data growth (G1).

**Architecture:** A = LLMHelper re-asks the other Flash Lite with the exact strings and yields an in-band `ANSWER_RESTART`
sentinel; WhatToAnswerLLM runs a fresh filter chain after it; the word guard, the engine, the router arbiter and the renderer restart
the answer in place. B is one log line. F is one scoring rule. G1 is a replay cut-off.

**Tech stack:** TypeScript (Electron main + React renderer), vitest, plain ESM harness modules (`.mjs`).

## Global Constraints

- One branch `fix/b1-1119` from **063c7712**; one commit per task; **no push**. Test first and watch it fail. Minimal code; match
  the surrounding style (long explanatory comments, one-line guards).
- Gates: `npx tsc --noEmit` (root) AND `npx tsc -p electron/tsconfig.json --noEmit` (6 pre-existing errors in electron — no new
  ones); vitest for the touched files plus the `electron/services` and `electron/llm` suites; `npm run build:electron`, then grep a
  marker of each fix in `dist-electron`.
- Never `AbortSignal.any` (leaks under Electron 33); forward stop signals with `addEventListener('abort', …, { once: true })` +
  `removeEventListener` in `finally`, as the existing code does.
- No prompt changes; no model changes; hedge trigger unchanged; the stall race (`NATIVELY_VERBAL_HEDGE=0`) unchanged.
- Never read `.env` or print keys, captured prompts or answer texts (the live probe prints counts only).
- Schedule: build ~12:45-14:30, smoke ~15:30, flight ~17:00 TST. Tasks 1-9 are code (~10-15 min each), 10 gates, 11 live probe.
- `$WT` = the checkout of `fix/b1-1119` the controller creates (a worktree with `node_modules` reachable, like the existing
  `.claude\worktrees\whole-turn`); `$MAIN` = `C:\Users\sotka\OneDrive\Masaüstü\natively-cluely-ai-assistant`. The run folders are
  untracked and live only in `$MAIN`: set `NATIVELY_RUNS_DIR=$MAIN\electron\test\golden\interview60.runs` for the fixture tests
  (Tasks 8, 9), or they skip.
- Line numbers are MAIN @ 063c7712 as read 2026-11-19; match by the quoted content.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## File map

| File | Task | Change |
|---|---|---|
| `electron/LLMHelper.ts` | 1, 2 | B log line; `deliverWithMidAnswerReask` + `reaskAfterMidAnswerFailure`; 2 call sites |
| `electron/LLMHelper.verbalHedge.test.ts` | 1, 2 | fake step `{ chunks, thenError }`; B1-B3, A1-A8 |
| `electron/llm/streamTaps.ts` (+test) | 2, 3 | `ANSWER_RESTART`; not a first token |
| `electron/llm/verbalStreamFilter.ts` (+test) | 3 | `cutAtWordBudget` restarts on the sentinel |
| `electron/llm/WhatToAnswerLLM.ts` | 4 | `restartable` fresh chain; cue guard reset |
| `electron/llm/WhatToAnswerLLM.midAnswerRestart.test.ts` (new) | 4 | W1, W2 |
| `electron/IntelligenceEngine.ts` | 5 | restart handling, 7th token argument |
| `electron/IntelligenceEngine.restart.test.ts` (new) | 5 | E1 |
| `electron/main.ts`, `electron/services/routerWiring.ts`, `electron/services/routerArbiter.ts` (+2 tests) | 6 | `restart` payload, `onRestart` |
| `src/lib/answerMessages.ts` (+test), `src/components/NativelyInterface.tsx`, `electron/preload.ts`, `src/types/electron.d.ts` | 7 | restart in place |
| `electron/test/golden/interview60.lib.mjs`, `interview60.metrics.mjs`, `interview60.metrics.test.ts` | 8 | F |
| `electron/services/ChipDeduper.paraphraseReplay.test.ts` | 9 | G1 |

---

### Task 0: Branch and baseline

- [ ] Controller creates `$WT` on `fix/b1-1119` from 063c7712 and confirms `git -C $WT log -1 --format=%h` prints `063c7712`.
- [ ] Baseline, recorded verbatim in the task report (pre-existing failures are not ours):
  ```
  cd $WT
  npx tsc -p electron/tsconfig.json --noEmit        # expect exactly the 6 pre-existing errors
  npx tsc --noEmit
  NATIVELY_RUNS_DIR=$MAIN/electron/test/golden/interview60.runs npx vitest run electron/services electron/llm electron/LLMHelper.verbalHedge.test.ts electron/test/golden/interview60.metrics.test.ts src/lib/answerMessages.test.ts
  ```
  Expected: `ChipDeduper.paraphraseReplay.test.ts` FAILS (`since` 704 ≠ 615) — that is G1; anything else failing is listed as pre-existing.

---

### Task 1: B — name the hedge loser's error when the back started on the trigger

**Files:** `electron/LLMHelper.verbalHedge.test.ts` (tests), `electron/LLMHelper.ts` ~3712-3714.

- [ ] **Step 1: tests.** Append inside the `describe('the verbal hedge races …')` block:
```ts
    // fix-1119 B: 8 of the 10 `other=failed` lines on 2026-11-17 named no reason — the loser failed AFTER the trigger, a path
    // that logged only `other=failed`. The pre-trigger front error (reason=front-error) is already named once, before the back starts.
    it('fix-1119 B1: front fails after the trigger, back wins: the warn names the front and its error', async () => {
        plan.push({ after: 3000, error: '503 late front' }, { after: 1000, chunks: ['Back answered.'] });
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const out = drain(technical(new LLMHelper('fake-gemini-key')));
            await vi.advanceTimersByTimeAsync(4000);
            await out;
            const warns = warn.mock.calls.map((c) => c.join(' '));
            const named = warns.filter((l) => l.includes('failed before its first token'));
            expect(named).toHaveLength(1);
            expect(named[0]).toMatch(/^\[LLMHelper\] verbal hedge: gemini-3\.5-flash-lite failed before its first token: .*503 late front/);
            expect(log.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('won by'))).toMatch(/won by gemini-3\.1-flash-lite at \d+ms; other=failed/);
        } finally {
            log.mockRestore();
            warn.mockRestore();
        }
    });

    it('fix-1119 B2: back fails, front wins after the trigger: the warn names the back and its error', async () => {
        plan.push({ after: 7000, chunks: ['Front answered late.'] }, { error: '503 back' });
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const out = drain(technical(new LLMHelper('fake-gemini-key')));
            await vi.advanceTimersByTimeAsync(7000);
            await out;
            const named = warn.mock.calls.map((c) => c.join(' ')).filter((l) => l.includes('failed before its first token'));
            expect(named).toHaveLength(1);
            expect(named[0]).toMatch(/^\[LLMHelper\] verbal hedge: gemini-3\.1-flash-lite failed before its first token: .*503 back/);
        } finally {
            log.mockRestore();
            warn.mockRestore();
        }
    });

    it('fix-1119 B3 (control): a front that fails before the trigger is named exactly once', async () => {
        plan.push({ error: '503 front' }, ['Back answered after the front failed.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const out = drain(technical(new LLMHelper('fake-gemini-key')));
            await vi.advanceTimersByTimeAsync(1);
            await out;
            expect(warn.mock.calls.map((c) => c.join(' ')).filter((l) => l.includes('failed before its first token'))).toHaveLength(1);
        } finally {
            log.mockRestore();
            warn.mockRestore();
        }
    });
```
- [ ] **Step 2: run, expect B1 and B2 FAIL (no such warn), B3 PASS:** `npx vitest run electron/LLMHelper.verbalHedge.test.ts -t "fix-1119 B"`
- [ ] **Step 3: implement.** In `streamGeminiWithHedge`, between the `loser.stop.abort()` line (~3713) and the `won by` log (~3714):
```ts
    // fix-1119 B: a loser that failed after the trigger was recorded only as `other=failed` (8 of 10 on 2026-11-17 had no reason).
    // A front that failed BEFORE the trigger (reason=front-error) is already named above, so it is not named twice.
    if (reason === 'trigger' && loser.settled?.kind === 'error') console.warn(`[LLMHelper] verbal hedge: ${loser.model} failed before its first token: ${(loser.settled.err as Error)?.message ?? String(loser.settled.err)}`);
```
- [ ] **Step 4: run, expect all PASS:** `npx vitest run electron/LLMHelper.verbalHedge.test.ts`
- [ ] **Step 5: commit** `fix(hedge): name the loser's error when the back started on the trigger` (+ attribution line).

---

### Task 2: A, part 1 — LLMHelper re-asks the other Flash Lite after a mid-answer death

**Files:** `electron/llm/streamTaps.ts`, `electron/LLMHelper.ts` (imports ~20-23, hedge 3679-3684 and 3707-3715, new methods after
`streamGeminiWithHedge`), `electron/LLMHelper.verbalHedge.test.ts`.

- [ ] **Step 1: the sentinel.** In `electron/llm/streamTaps.ts`, after the `SENTINEL_CHUNK` constant:
```ts
/**
 * fix-1119 A: one whole chunk, yielded by LLMHelper when the answer model died mid-answer and the other Flash Lite was re-asked
 * with the same strings: what was streamed before it is void. WhatToAnswerLLM runs a fresh filter chain after it, cutAtWordBudget
 * restarts its count, IntelligenceEngine restarts the answer in place. Never shown, never counted as a token.
 */
export const ANSWER_RESTART = '__answer_restart__';
```
- [ ] **Step 2: the fake learns a mid-answer death.** In `LLMHelper.verbalHedge.test.ts`:
  - extend the plan type: `type MidStep = { chunks: string[]; thenError: string };` and add `| MidStep` to the `plan` union;
  - in `stream()`, as the FIRST branch:
```ts
        if (typeof streamed === 'object' && !Array.isArray(streamed) && 'thenError' in streamed) {
            for (const text of streamed.chunks) yield { text: () => text };
            throw new Error(streamed.thenError);   // fix-1119 A: the 2026-11-17 EF01 shape — words, then the SDK throws
        }
```
  - imports: `import { ANSWER_RESTART } from './llm/streamTaps';`
  - helpers after `drain`:
```ts
/** Drain until the end or the first error, keeping what streamed before it. */
async function drainUntilError(gen: AsyncGenerator<string, void, unknown>) {
    const chunks: string[] = [];
    try { for await (const chunk of gen) chunks.push(chunk); return { chunks, err: undefined as Error | undefined }; }
    catch (err) { return { chunks, err: err as Error }; }
}
const MID = (thenError = 'Incomplete JSON segment at the end') => ({ chunks: ['A Docker image is ', 'the read-only template'], thenError });
const lines = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((c) => c.join(' '));
const behavioral = (helper: LLMHelper, signal?: AbortSignal) =>
    helper.streamVerbalWithGeminiFlash('what is a docker image', VERBAL_WHAT_TO_ANSWER_PROMPT, undefined, undefined, false, signal);
```
- [ ] **Step 3: tests** (new `describe` after the existing one, same `beforeEach`/`afterEach` body — fake timers, `plan`/`signals`
  cleared, `NATIVELY_VERBAL_HEDGE=1`, trigger and level env deleted; copy them):
```ts
describe('fix-1119 A: a winner that dies after its first token is re-asked once on the other Flash Lite', () => {
    // beforeEach / afterEach: copy the ones of the describe above verbatim.

    it('A1: front 3.5-lite dies mid-answer: 3.1-lite (LOW) is asked with the same strings; restart sentinel, label, then the new answer', async () => {
        plan.push(MID(), ['A container is a running instance of an image.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const out = drain(technical(new LLMHelper('fake-gemini-key')));
            await vi.advanceTimersByTimeAsync(1);
            const chunks = await out;
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            const [a, b] = generateContentStream.mock.calls.map((c) => c[0] as any);
            expect(b.config?.thinkingConfig?.thinkingLevel).toBe('LOW');
            expect(JSON.stringify(b.contents)).toBe(JSON.stringify(a.contents));
            expect(JSON.stringify(b.config?.systemInstruction)).toBe(JSON.stringify(a.config?.systemInstruction));
            expect(chunks).toEqual([
                '__model_source:gemini-3.5-flash-lite (hedge)__', 'A Docker image is ', 'the read-only template',
                ANSWER_RESTART, '__model_source:gemini-3.1-flash-lite (fallback)__', 'A container is a running instance of an image.',
            ]);
            expect(lines(log).filter((l) => l.includes('verbal re-ask'))).toHaveLength(1);
            expect(lines(log).find((l) => l.includes('verbal re-ask'))).toMatch(/^\[LLMHelper\] verbal re-ask: gemini-3\.5-flash-lite died mid-answer \(Incomplete JSON segment at the end\); gemini-3\.1-flash-lite restarted the answer, first token at \d+ms$/);
        } finally { log.mockRestore(); }
    });

    it('A1b: trigger-path winner 3.1-lite dies mid-answer: 3.5-lite is re-asked at HIGH', async () => {
        plan.push('silent', MID(), ['Re-asked answer.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const out = drain(technical(new LLMHelper('fake-gemini-key')));
            await vi.advanceTimersByTimeAsync(2600);
            const chunks = await out;
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite']);
            expect((generateContentStream.mock.calls[2][0] as any).config?.thinkingConfig?.thinkingLevel).toBe('HIGH');
            expect(chunks.filter((c) => c === ANSWER_RESTART)).toHaveLength(1);
            expect(chunks.at(-1)).toBe('Re-asked answer.');
        } finally { log.mockRestore(); }
    });

    it('A2: the re-ask fails before its first token: the ORIGINAL error propagates, no sentinel, one warn', async () => {
        plan.push(MID(), { error: '503 reask' });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const out = drainUntilError(technical(new LLMHelper('fake-gemini-key')));
            await vi.advanceTimersByTimeAsync(1);
            const { chunks, err } = await out;
            expect(err?.message).toBe('Incomplete JSON segment at the end');
            expect(chunks).not.toContain(ANSWER_RESTART);
            const reask = lines(warn).filter((l) => l.includes('verbal re-ask'));
            expect(reask).toHaveLength(1);
            expect(reask[0]).toMatch(/^\[LLMHelper\] verbal re-ask: gemini-3\.1-flash-lite failed: .*503 reask.* after gemini-3\.5-flash-lite died mid-answer \(Incomplete JSON segment at the end\); ending the answer as before$/);
        } finally { warn.mockRestore(); log.mockRestore(); }
    });

    it('A3: the re-ask is silent: at 8000 ms (10 s queue stall bound − 2 s) it is aborted and the original error propagates', async () => {
        plan.push(MID(), 'silent');
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            let settled = false;
            const out = drainUntilError(technical(new LLMHelper('fake-gemini-key'))).finally(() => { settled = true; });
            await vi.advanceTimersByTimeAsync(7999);
            expect(settled).toBe(false);
            await vi.advanceTimersByTimeAsync(1);
            const { chunks, err } = await out;
            expect(err?.message).toBe('Incomplete JSON segment at the end');
            expect(chunks).not.toContain(ANSWER_RESTART);
            expect(signals[1]?.aborted).toBe(true);
            expect(lines(warn).find((l) => l.includes('verbal re-ask'))).toMatch(/no first token in 8000ms/);
        } finally { warn.mockRestore(); log.mockRestore(); }
    });

    it('A4: a newer generation during the re-ask wait ends the answer quietly and aborts the re-ask request', async () => {
        plan.push(MID(), 'silent');
        const ctl = new AbortController();
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const out = drainUntilError(behavioral(new LLMHelper('fake-gemini-key'), ctl.signal));
            await vi.advanceTimersByTimeAsync(1000);
            ctl.abort();
            await vi.advanceTimersByTimeAsync(0);
            const { chunks, err } = await out;
            expect(err).toBeUndefined();
            expect(chunks).not.toContain(ANSWER_RESTART);
            expect(signals[1]?.aborted).toBe(true);
        } finally { log.mockRestore(); }
    });

    it('A5: a winner that throws after the generation was stopped is not re-asked (today\'s path)', async () => {
        plan.push(MID('aborted'));
        const ctl = new AbortController();
        const gen = behavioral(new LLMHelper('fake-gemini-key'), ctl.signal);
        expect((await gen.next()).value).toBe('__model_source:gemini-3.5-flash-lite (hedge)__');
        expect((await gen.next()).value).toBe('A Docker image is ');
        ctl.abort();
        const { err } = await drainUntilError(gen);
        expect(err?.message).toBe('aborted');
        expect(asked()).toEqual(['gemini-3.5-flash-lite']);
    });

    it('A6: the re-ask also dies after its first token: that error propagates, no third request', async () => {
        plan.push(MID(), { chunks: ['A container is '], thenError: 'socket hang up' });
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const out = drainUntilError(technical(new LLMHelper('fake-gemini-key')));
            await vi.advanceTimersByTimeAsync(1);
            const { chunks, err } = await out;
            expect(err?.message).toBe('socket hang up');
            expect(chunks.filter((c) => c === ANSWER_RESTART)).toHaveLength(1);
            expect(asked()).toHaveLength(2);
        } finally { log.mockRestore(); }
    });

    it('A7: a consumer that stops on the restart sentinel aborts the re-ask request', async () => {
        plan.push(MID(), ['A container is a running instance of an image.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            for await (const c of technical(new LLMHelper('fake-gemini-key'))) { if (c === ANSWER_RESTART) break; }
            await vi.advanceTimersByTimeAsync(0);
            expect(asked()).toHaveLength(2);
            expect(signals[1]?.aborted).toBe(true);
        } finally { log.mockRestore(); }
    });

    it('A8 (scope pin): with NATIVELY_VERBAL_HEDGE=0 a mid-answer death still propagates with one request (the stall race is unchanged)', async () => {
        process.env[VERBAL_HEDGE_ENV] = '0';
        plan.push(MID());
        const { err } = await drainUntilError(technical(new LLMHelper('fake-gemini-key')));
        expect(err?.message).toBe('Incomplete JSON segment at the end');
        expect(asked()).toHaveLength(1);
    });
});
```
  Note for the implementer: if `streamWithGeminiModel` reshapes chunks (it should not — the existing tests read them verbatim) or
  the request config keys differ, adjust the A1 assertions to the existing tests' vocabulary, never the behaviour.
- [ ] **Step 4: run, expect A1, A1b, A2 (warn missing), A3, A4, A6, A7 FAIL; A5 and A8 PASS already (they pin today's behaviour):**
  `npx vitest run electron/LLMHelper.verbalHedge.test.ts -t "fix-1119 A"`
- [ ] **Step 5: implement.** Imports in `LLMHelper.ts`:
```ts
import { ANSWER_RESTART } from "./llm/streamTaps"
import { answerStallMs, DEFAULT_ANSWER_STALL_MS } from "./services/turnFeed"
```
  (turnFeed has type-only imports: no cycle.) Call sites in `streamGeminiWithHedge`:
```ts
      yield* this.deliverWithMidAnswerReask(deliverUntilAbort(front, frontFirst.value), FRONT, userMessage, imagePaths, systemInstruction, answerSignal);
```
  (replacing `yield* deliverUntilAbort(front, frontFirst.value);` ~3682) and
```ts
    yield* this.deliverWithMidAnswerReask(deliverUntilAbort(winner.leg, winner.value), winner.leg.model, userMessage, imagePaths, systemInstruction, answerSignal);
```
  (replacing the last line ~3715). New methods right after `streamGeminiWithHedge`:
```ts
  /**
   * fix-1119 A: the hedge's winner can die AFTER its first token — 2026-11-17 EF01: 3.5-lite sent a few words, then the SDK threw
   * "Incomplete JSON segment at the end", and the reader kept half a sentence (the flight's only wrong answer). `delivered` can only
   * throw after its first token (deliver holds it already). Unless the generation was stopped (a newer one, or the cap — never a model
   * failure), the other Flash Lite is re-asked once with the same two strings; see reaskAfterMidAnswerFailure.
   */
  private async * deliverWithMidAnswerReask(
    delivered: AsyncGenerator<string, void, unknown>,
    model: string,
    userMessage: string,
    imagePaths: string[] | undefined,
    systemInstruction: string,
    answerSignal?: AbortSignal,
  ): AsyncGenerator<string, void, unknown> {
    let failure: unknown;
    try {
      yield* delivered;
      return;
    } catch (err) {
      if (answerSignal?.aborted) throw err;   // stopped, not failed: today's path
      failure = err;
    }
    yield* this.reaskAfterMidAnswerFailure(model, failure, userMessage, imagePaths, systemInstruction, answerSignal);
  }

  /**
   * One request to the other Flash Lite (3.5-lite HIGH, 3.1-lite LOW: keyed on the model, as the hedge's legs), raced against its own
   * first-token deadline and the generation's signal. Its first token is preceded by ANSWER_RESTART (the consumers drop what the dead
   * stream showed) and the `(fallback)` label. A deadline, a failure or an empty stream throws the ORIGINAL error: today's handling,
   * partial kept. A failure after the re-ask's own first token propagates: there is no second re-ask.
   */
  private async * reaskAfterMidAnswerFailure(
    failedModel: string,
    failure: unknown,
    userMessage: string,
    imagePaths: string[] | undefined,
    systemInstruction: string,
    answerSignal?: AbortSignal,
  ): AsyncGenerator<string, void, unknown> {
    const other = failedModel === GEMINI_FLASH_FALLBACK_MODEL ? GEMINI_FLASH_MODEL : GEMINI_FLASH_FALLBACK_MODEL;
    const why = (failure as Error)?.message ?? String(failure);
    // Under the answer queue's stall bound (QB1: that long after the last token the next queued answer starts, and its start aborts
    // this one), less 2 s for the time already spent since the dead stream's last token: 8000 ms at the default 10 s.
    const deadlineMs = Math.max(1_000, (answerStallMs() || DEFAULT_ANSWER_STALL_MS) - 2_000);
    const t0 = Date.now();
    const stop = new AbortController();
    const gen = this.streamWithGeminiModel(userMessage, other, imagePaths, systemInstruction, stop.signal, other === GEMINI_FLASH_FALLBACK_MODEL ? 'HIGH' : 'LOW');
    type Next = { kind: 'token'; value: string } | { kind: 'empty' } | { kind: 'error'; err: unknown };
    let timer!: NodeJS.Timeout;
    const deadline = new Promise<'deadline'>((resolve) => { timer = setTimeout(() => resolve('deadline'), deadlineMs); });
    const ab = abortRace(answerSignal);
    let first: Next | 'deadline' | 'abort';
    try {
      first = await Promise.race([
        gen.next().then(
          (r): Next => (r.done || !r.value ? { kind: 'empty' } : { kind: 'token', value: r.value }),
          (err): Next => ({ kind: 'error', err }),
        ),
        deadline,
        ab.promise,
      ]);
    } finally {
      clearTimeout(timer);
      ab.dispose();
    }
    if (first === 'abort') { stop.abort(); throwIfTimeout(answerSignal); return; }
    if (first === 'deadline' || first.kind !== 'token') {
      stop.abort();   // a still-pending next() rejects into the handler above: no unhandled rejection
      const how = first === 'deadline' ? `no first token in ${deadlineMs}ms`
        : first.kind === 'error' ? `failed: ${(first.err as Error)?.message ?? String(first.err)}` : 'ended empty';
      console.warn(`[LLMHelper] verbal re-ask: ${other} ${how} after ${failedModel} died mid-answer (${why}); ending the answer as before`);
      throw failure;
    }
    console.log(`[LLMHelper] verbal re-ask: ${failedModel} died mid-answer (${why}); ${other} restarted the answer, first token at ${Date.now() - t0}ms`);
    const stopOnAbort = () => stop.abort();
    answerSignal?.addEventListener('abort', stopOnAbort, { once: true });
    try {
      // Hand-yielded outside `yield* gen`: a consumer that stops on one of these never reaches gen's own finally, so close it here,
      // not awaited (it is parked at its first yield: the close aborts at once) — the deliver() pattern above.
      let delivered = false;
      try {
        yield ANSWER_RESTART;
        // Label carries no "_" — consumers match /__model_source:([^_]+)__/; "(fallback)" is the switch WhatToAnswerLLM re-announces.
        yield `__model_source:${other} (fallback)__`;
        yield first.value;
        delivered = true;
      } finally {
        if (!delivered) gen.return(undefined);
      }
      yield* gen;
    } finally {
      answerSignal?.removeEventListener('abort', stopOnAbort);
    }
  }
```
- [ ] **Step 6: run, expect all PASS:** `npx vitest run electron/LLMHelper.verbalHedge.test.ts electron/LLMHelper.stallFallback.test.ts electron/LLMHelper.abortOnClose.test.ts`
- [ ] **Step 7: calibrate (rule 8):** temporarily change `if (answerSignal?.aborted) throw err;` to `if (true) throw err;` → A1 must
  FAIL; restore. Temporarily set the deadline to `deadlineMs + 1` → A3 must FAIL; restore. Report both.
- [ ] **Step 8: commit** `fix(hedge): a winner that dies mid-answer is re-asked once on the other Flash Lite` (+ attribution).

---

### Task 3: A, part 2 — the sentinel is not a token, and the word guard restarts its count

**Files:** `electron/llm/streamTaps.ts` + `streamTaps.test.ts`; `electron/llm/verbalStreamFilter.ts` (~944) + `verbalStreamFilter.test.ts`.

- [ ] **Step 1: tests.** `streamTaps.test.ts` (import `ANSWER_RESTART` too):
```ts
    it('fix-1119 A: ANSWER_RESTART passes through but is neither the first token nor part of the head', async () => {
        const firsts: number[] = []; const heads: string[] = [];
        const out = await drain(tapFirstToken(chunks([ANSWER_RESTART, 'Hi']), (ms) => firsts.push(ms), (h) => heads.push(h)));
        expect(out).toEqual([ANSWER_RESTART, 'Hi']);
        expect(firsts).toHaveLength(1);
        expect(heads).toEqual(['Hi']);
    });
```
  `verbalStreamFilter.test.ts`, inside `describe('cutAtWordBudget …')` (add `import { ANSWER_RESTART } from './streamTaps';`):
```ts
    it('fix-1119 A: ANSWER_RESTART passes through, drops the dead stream\'s held tail and restarts the count', async () => {
        async function* src() { yield 'One two three. Four fi'; yield ANSWER_RESTART; yield 'Alpha beta.'; }
        const done: any[] = []; const out: string[] = [];
        for await (const c of cutAtWordBudget(src(), { limit: 80, floor: 40, onDone: (r) => done.push(r) })) out.push(c);
        expect(out).toContain(ANSWER_RESTART);
        expect(out.join('')).not.toContain('Four');
        expect(out.slice(out.indexOf(ANSWER_RESTART) + 1).join('')).toBe('Alpha beta.');
        expect(done).toEqual([{ words: 2, cut: false, allowance: false }]);
    });
```
- [ ] **Step 2: run, expect both FAIL:** `npx vitest run electron/llm/streamTaps.test.ts electron/llm/verbalStreamFilter.test.ts -t "fix-1119"`
- [ ] **Step 3: implement.** `streamTaps.ts`, in `tapFirstToken`:
```ts
        const isSentinel = SENTINEL_CHUNK.test(chunk) || chunk === ANSWER_RESTART;
```
  `verbalStreamFilter.ts`: `import { ANSWER_RESTART } from "./streamTaps";` with the other imports; in `cutAtWordBudget`'s loop,
  right after the `SENTINEL_CHUNK` line (~944):
```ts
        // fix-1119 A: the answer restarted (LLMHelper re-asked after a mid-answer death): what was streamed is void, so is the tail
        // held for a sentence end; the count, and the one budget line, measure the answer the reader ends with.
        if (chunk === ANSWER_RESTART) { emitted = 0; inWord = false; mode = 'stream'; carry = ''; decided = false; payload = false; probe = ''; yield chunk; continue; }
```
- [ ] **Step 4: run, expect PASS:** `npx vitest run electron/llm/streamTaps.test.ts electron/llm/verbalStreamFilter.test.ts`
- [ ] **Step 5: commit** `fix(answer): the restart sentinel is not a token and restarts the word guard` (+ attribution).

---

### Task 4: A, part 3 — WhatToAnswerLLM runs a fresh filter chain after the sentinel

**Files:** `electron/llm/WhatToAnswerLLM.ts` (imports 8; new method after `nameStallSwitch` ~135; `onCuesOnce` ~416-425;
`filteredAndNamed` ~442-443); new `electron/llm/WhatToAnswerLLM.midAnswerRestart.test.ts`.

- [ ] **Step 1: test file** (harness of `WhatToAnswerLLM.hedgeRedirect.test.ts`: real WhatToAnswerLLM over the real LLMHelper, only
  the SDK stubbed; real timers — the fake answers at once):
```ts
// fix-1119 A: the real WhatToAnswerLLM over the real LLMHelper, only the Gemini SDK stubbed. The hedge's winner dies after its first
// words (2026-11-17 EF01); LLMHelper re-asks the other Flash Lite and yields ANSWER_RESTART; the text after it must run through a
// FRESH filter chain (its own cue block reported, its own words counted) and the reader's answer is the re-ask's alone.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

/** Per call, in call order: 'error' = 503 before any token; { thenFail } = its chunks, then the connection drops; else the chunks. */
const plan: Array<'error' | string[] | { thenFail: string[] }> = [];
const generateContentStream = vi.fn(async (_params: { model: string }) => {
    const step = plan[generateContentStream.mock.calls.length - 1] ?? ['unplanned call'];
    if (step === 'error') throw new Error('got status: 503 Service Unavailable');
    const streamed = step;
    async function* stream() {
        if ('thenFail' in streamed) {
            for (const text of streamed.thenFail) yield { text: () => text };
            throw new Error('Incomplete JSON segment at the end');
        }
        for (const text of streamed) yield { text: () => text };
    }
    return stream();
});
vi.mock('@google/genai', () => ({
    GoogleGenAI: vi.fn().mockImplementation(() => ({ models: { generateContentStream } })),
}));

import { LLMHelper } from '../LLMHelper';
import { WhatToAnswerLLM, NO_ANSWER_SENTINEL } from './WhatToAnswerLLM';
import { ANSWER_RESTART } from './streamTaps';

const TECHNICAL = { intent: 'general', confidence: 0.9, answerShape: '' } as any;
const asked = () => generateContentStream.mock.calls.map((c) => c[0].model);
const spoken = (chunks: string[]) => chunks.join('').replace(/__model_source:[^_]*__/g, '').trim();
async function drain(gen: AsyncGenerator<string>): Promise<string[]> {
    const chunks: string[] = [];
    for await (const chunk of gen) chunks.push(chunk);
    return chunks;
}
const DEAD = { thenFail: ['__CUES__\n1| Image is a template\n\n', 'An image is the read-only template. ', 'A contai'] };
const REASK = ['__CUES__\n1| Container runs an image\n\n', 'A container is a running instance of an image. ', 'It adds a writable layer.'];

const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_VERBAL_PRIMARY_MODEL', 'NATIVELY_GEMINI_THINKING_LEVEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
beforeEach(() => { generateContentStream.mockClear(); plan.length = 0; for (const k of ENV) delete process.env[k]; });
afterEach(() => { for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

describe('fix-1119 A: a mid-answer death restarts the answer through a fresh filter chain', () => {
    it('W1: one sentinel; after it only the re-ask, its own cues reported, one budget line for its words, no failure', async () => {
        plan.push(DEAD, REASK);
        const cues: string[][] = [];
        const log = vi.spyOn(console, 'log');
        const err = vi.spyOn(console, 'error');
        try {
            const chunks = await drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key'))
                .generateStream('What is the difference between a Docker image and a container?', undefined, TECHNICAL, undefined, false, undefined, undefined, (c) => cues.push(c)));
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            const at = chunks.indexOf(ANSWER_RESTART);
            expect(chunks.filter((c) => c === ANSWER_RESTART)).toHaveLength(1);
            expect(spoken(chunks.slice(0, at))).toContain('read-only template');
            expect(spoken(chunks.slice(at + 1))).toBe('A container is a running instance of an image. It adds a writable layer.');
            expect(chunks.slice(at + 1).some((c) => c === '__model_source:gemini-3.1-flash-lite (fallback)__')).toBe(true);
            expect(cues).toHaveLength(2);
            expect(cues[1].join(' ')).toContain('Container runs an image');
            const budget = log.mock.calls.map((c) => c.join(' ')).filter((l) => l.startsWith('[Answer] budget:'));
            expect(budget).toEqual(['[Answer] budget: words=14 cut=no allowance=no']);
            expect(err.mock.calls.some((c) => String(c[0]).includes('Stream failed'))).toBe(false);
        } finally { log.mockRestore(); err.mockRestore(); }
    });

    it('W2: the re-ask fails: today\'s handling — the partial, then the failure text; no sentinel', async () => {
        plan.push(DEAD, 'error');
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const chunks = await drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key'))
                .generateStream('What is the difference between a Docker image and a container?', undefined, TECHNICAL));
            expect(chunks).not.toContain(ANSWER_RESTART);
            expect(spoken(chunks)).toContain('read-only template');
            expect(chunks.at(-1)).toBe(`${NO_ANSWER_SENTINEL}the answer model failed: Incomplete JSON segment at the end]`);
            expect(err.mock.calls.filter((c) => String(c[0]).includes('Stream failed'))).toHaveLength(1);
        } finally { err.mockRestore(); warn.mockRestore(); }
    });
});
```
  (If the cue parser's output shape differs from one string per `N| text` line, assert on `cues[1]` by its content, not by shape.
  `words=14` counts "A container is a running instance of an image. It adds a writable layer."; recount if the fixture changes.)
- [ ] **Step 2: run, expect W1 FAIL (the sentinel leaks into the old chain / no second cue report), W2 PASS:**
  `npx vitest run electron/llm/WhatToAnswerLLM.midAnswerRestart.test.ts`
- [ ] **Step 3: implement.** Import: `import { tapFirstToken, ANSWER_RESTART } from "./streamTaps";`. Module scope, after `HEDGE_WINNER`:
```ts
/** fix-1119 A: thrown through an abandoned filter chain by `restartable`, and caught only there. */
const RESTART_MARK = Symbol('answer restart');
```
  New method after `nameStallSwitch`:
```ts
    /**
     * fix-1119 A: LLMHelper restarts the raw stream at ANSWER_RESTART (it re-asked the other Flash Lite after a mid-answer death).
     * Every filter keeps state — the cue block is decided once, line prefixes and the offers block are buffered — so the text after
     * the sentinel runs through a FRESH `chain`. The old chain is abandoned mid-stream: a private symbol is thrown through it, so none
     * of its end-of-stream flushes or callbacks run (no filter catches). The sentinel is passed on, outside the chain, for the word
     * guard and the engine. A consumer that stops early still closes `raw`, as before.
     */
    private async *restartable(
        raw: AsyncGenerator<string>,
        chain: (raw: AsyncGenerator<string>) => AsyncGenerator<string>,
        onRestart: () => void,
    ): AsyncGenerator<string> {
        for (;;) {
            async function* segment(): AsyncGenerator<string> {
                let handedOver = false;
                try {
                    for (;;) {
                        const r = await raw.next();
                        if (r.done) return;
                        if (r.value === ANSWER_RESTART) { handedOver = true; throw RESTART_MARK; }
                        yield r.value;
                    }
                } finally {
                    if (!handedOver) await raw.return(undefined);
                }
            }
            try {
                yield* chain(segment());
                return;
            } catch (e) {
                if (e !== RESTART_MARK) throw e;
            }
            onRestart();
            yield ANSWER_RESTART;
        }
    }
```
  In `generateStream`, `onCuesOnce` stays; replace `filteredAndNamed` (~442-443) with:
```ts
                const filteredAndNamed = (raw: AsyncGenerator<string>) =>
                    this.restartable(
                        raw,
                        (r) => this.nameStallSwitch(r, filtered, (model) => { answering = model; }),
                        // fix-1119 A: the re-ask writes its own cue block; report it (the engine shows it with the restarted answer).
                        () => { cuesSent = false; },
                    );
```
- [ ] **Step 4: run, expect PASS, and the neighbours unchanged:**
  `npx vitest run electron/llm/WhatToAnswerLLM.midAnswerRestart.test.ts electron/llm/WhatToAnswerLLM.hedgeRedirect.test.ts electron/llm/WhatToAnswerLLM.hedgeCues.test.ts electron/llm/WhatToAnswerLLM.cues.test.ts electron/llm/WhatToAnswerLLM.budget.test.ts electron/llm/WhatToAnswerLLM.answeringModel.test.ts electron/llm/verbalFallback.test.ts`
- [ ] **Step 5: calibrate:** temporarily make `onRestart` a no-op → W1's `cues` length must FAIL (1); restore.
- [ ] **Step 6: commit** `fix(answer): a restarted answer runs through a fresh filter chain` (+ attribution).

---

### Task 5: A, part 4 — IntelligenceEngine restarts the answer in place

**Files:** `electron/IntelligenceEngine.ts` (event type 53; imports ~15; loop 505-545); new `electron/IntelligenceEngine.restart.test.ts`.

- [ ] **Step 1: test:**
```ts
import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

import { IntelligenceEngine } from './IntelligenceEngine';
import { SessionTracker } from './SessionTracker';
import { WhatToAnswerLLM } from './llm/WhatToAnswerLLM';
import { ANSWER_RESTART } from './llm/streamTaps';

// fix-1119 A: generateStream stubbed the way WhatToAnswerLLM.restartable drives it: the dead stream's cues and words, the sentinel,
// the re-ask's cues (reported by the fresh chain, after the sentinel), its source label, its words.
describe('runWhatShouldISay: ANSWER_RESTART restarts the answer in place', () => {
    afterEach(() => vi.restoreAllMocks());

    it('E1: the next visible token carries restart=true (7th argument) and the new cues; history and the final hold the re-ask only', async () => {
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* (_t: any, _tc: any, _ir: any, _img: any, _f: any, _s: any, _l: any, onCues?: (c: string[]) => void) {
            onCues?.(['old cue']);
            yield 'Half an ';
            yield ANSWER_RESTART;
            onCues?.(['new cue']);
            yield '__model_source:gemini-3.1-flash-lite (fallback)__';
            yield 'Whole answer.';
        });
        const logs: string[] = [];
        vi.spyOn(console, 'log').mockImplementation((...a: any[]) => { logs.push(a.map(String).join(' ')); });
        const engine = new IntelligenceEngine({} as any, new SessionTracker());
        const tok: any[][] = []; const fin: any[][] = []; const src: string[] = [];
        engine.on('suggested_answer_token', (...a: any[]) => { tok.push(a); });
        engine.on('suggested_answer', (...a: any[]) => { fin.push(a); });
        engine.on('suggested_answer_source', (label: string) => { src.push(label); });
        await engine.runWhatShouldISay('What is a container?', 1.0, undefined, { intentOverride: 'verbal', bypassCooldown: true, turnId: 4 });
        expect(tok.map((a) => a[0])).toEqual(['Half an ', 'Whole answer.']);
        expect(tok[0]).toHaveLength(6);
        expect(tok[0][4]).toEqual(['old cue']);
        expect(tok[1]).toHaveLength(7);
        expect(tok[1][3]).toBe(false);            // replace untouched
        expect(tok[1][4]).toEqual(['new cue']);
        expect(tok[1][5]).toBe(4);
        expect(tok[1][6]).toBe(true);
        expect(src).toContain('gemini-3.1-flash-lite (fallback)');
        expect(fin[0][0]).toBe('Whole answer.');
        expect(logs).toContain('[Answer] full: "Whole answer."');
        expect(logs.some((l) => /^\[IntelligenceEngine\] answer restarted turn=4: 8 chars of the dead stream dropped$/.test(l))).toBe(true);
    });
});
```
  (If `runWhatShouldISay` needs more options for a turnId run, copy them from `IntelligenceEngine.turnEvents.test.ts`'s `BASE`.)
- [ ] **Step 2: run, expect FAIL** (the sentinel is emitted as a token): `npx vitest run electron/IntelligenceEngine.restart.test.ts`
- [ ] **Step 3: implement.** Event type (53):
```ts
    'suggested_answer_token': (token: string, question: string, confidence: number, replace?: boolean, cues?: string[], turnId?: number, restart?: boolean) => void;
```
  Import: `import { ANSWER_RESTART } from './llm/streamTaps';`. Before `for await (const token of stream)` (~513):
```ts
            // fix-1119 A: set by ANSWER_RESTART; the next visible token restarts the answer in place (a 7th argument, true — every other
            // token keeps today's six).
            let restartNext = false;
            const emitToken = (text: string, replace: boolean, cues: string[] | undefined) => {
                if (!restartNext) { this.emit('suggested_answer_token', text, question || 'inferred', confidence, replace, cues, options.turnId ?? undefined); return; }
                restartNext = false;
                this.emit('suggested_answer_token', text, question || 'inferred', confidence, replace, cues, options.turnId ?? undefined, true);
            };
```
  In the loop, right after the generation-id check block:
```ts
                // fix-1119 A: the answer model died mid-answer and LLMHelper re-asked the other Flash Lite: what was shown is void. History,
                // the final event and `[Answer] full:` hold the re-ask's answer only; its cues arrive after this sentinel.
                if (token === ANSWER_RESTART) {
                    console.log(`[IntelligenceEngine] answer restarted turn=${options.turnId ?? 'none'}: ${fullAnswer.length} chars of the dead stream dropped`);
                    fullAnswer = '';
                    pendingCues = null;
                    restartNext = true;
                    continue;
                }
```
  and replace the two `this.emit('suggested_answer_token', …)` calls (534, 543) with `emitToken(stripped, replace, cues);` and
  `emitToken(token, replace, cues);`.
- [ ] **Step 4: run, expect PASS, plus the engine suites:** `npx vitest run electron/IntelligenceEngine.restart.test.ts electron/IntelligenceEngine.turnEvents.test.ts electron/IntelligenceEngine.cues.test.ts electron/IntelligenceEngine.answerCap.test.ts`
- [ ] **Step 5: commit** `fix(answer): the engine restarts a re-asked answer in place` (+ attribution).

---

### Task 6: A, part 5 — the restart flag through main.ts, routerWiring and the arbiter

**Files:** `electron/main.ts` 2772-2776; `electron/services/routerWiring.ts` 44-46 (+ `routerWiring.test.ts`);
`electron/services/routerArbiter.ts` 12, 336-338, new method after `onSupersede` (+ `routerArbiter.test.ts`).

- [ ] **Step 1: tests.** `routerWiring.test.ts`, in `describe('engine listeners build today's payloads …')`:
```ts
  it('fix-1119 A: onToken with restart=true adds restart:true; without it the key is absent', () => {
    const { w, calls } = setup();
    w.onToken('hi', 'q?', 0.9, false, undefined, 7, true);
    expect(calls[0][1].p).toEqual({ token: 'hi', question: 'q?', confidence: 0.9, replace: false, turnId: 7, origin: 'pipeline', restart: true });
    w.onToken('hi', 'q?', 0.9, false, undefined, 7);
    expect(Object.keys(calls[1][1].p)).not.toContain('restart');
  });
```
  `routerArbiter.test.ts`, new describe at the end:
```ts
describe('RouterArbiter: fix-1119 A restart (same generation, re-asked after a mid-answer death)', () => {
  it('pipeline shown: the restart token is forwarded with restart:true; no stale end is expected; one line after the completed end', () => {
    const h = boot();
    h.a.setRouterUp(false, Q - 3000);
    dispatch(h);
    h.a.forward(src(1, 'gemini')); h.a.forward(tok(1, 'Half '));
    h.a.forward(src(1, 'gemini-other (fallback)')); h.a.forward(tok(1, 'Whole.', { restart: true }));
    h.a.forward(fin(1, 'Whole.')); h.a.forward(hist(1, 'Whole.')); h.a.forward(end(1, 'completed'));
    h.a.turnClosed(1, Q + 3000);
    expect(sigs(h)).toEqual(['src:gemini@1', 'tok:Half |pipeline@1', 'src:gemini-other (fallback)@1', 'tok:Whole.|pipeline@1', 'fin:Whole.|pipeline@1']);
    expect((h.sent[3] as { p: { restart?: boolean } }).p.restart).toBe(true);
    expect(h.diag.filter((l) => l.startsWith('[Router] end dropped'))).toEqual([]);
    expect(lines(h)).toHaveLength(1);
    expect(h.history.map((x) => x.text)).toEqual(['Whole.']);
  });

  it('decision pending: the dead stream\'s held tokens are dropped at the restart; the release shows the re-ask only', () => {
    const h = boot();
    dispatch(h);
    h.a.forward(src(1, 'gemini')); h.a.forward(tok(1, 'Half ')); h.a.forward(tok(1, 'more '));
    h.a.forward(tok(1, 'Whole.', { restart: true })); h.a.forward(fin(1, 'Whole.')); h.a.forward(end(1));
    h.go(Q + 600); h.a.routerTurn(rt(1, 'hard', Q + 600, done(Q + 600)));
    expect(sigs(h)).toEqual(['src:gemini@1', 'tok:Whole.|pipeline@1', 'fin:Whole.|pipeline@1']);
  });
});
```
- [ ] **Step 2: run, expect FAIL:** `npx vitest run electron/services/routerWiring.test.ts electron/services/routerArbiter.test.ts -t "fix-1119"`
- [ ] **Step 3: implement.**
  - `routerArbiter.ts` 12: add `restart?: true` to `TokenPayload` (after `label?`).
  - `forward`, `case 'token'` (336-337), first line of the case:
```ts
        if (ev.p.restart) this.onRestart(t);   // fix-1119 A: before the replace check — a restart is not a supersede
```
  - after `onSupersede`:
```ts
  /**
   * fix-1119 A: the pipeline stream restarted in place — LLMHelper re-asked the other Flash Lite after the answer model died
   * mid-answer. Same generation, so unlike a supersede no stale end is coming (staleEnds untouched) and a Live display is not
   * stopped. What the stream said so far is void: its text, and its held tokens/final (sources kept, the label may be pending).
   */
  private onRestart(t: Turn): void {
    t.pipeText = ''; t.finalText = null;
    t.held = t.held.filter((o) => o.ch === 'source');
  }
```
  - `routerWiring.ts` `onToken`:
```ts
    onToken(token: string, question: string, confidence: number, replace?: boolean, cues?: string[], turnId?: number, restart?: boolean): void {
      arbiter.forward({ ch: 'token', p: { token, question, confidence, replace: replace === true, ...(cues ? { cues } : {}), ...pipelineTag(turnId), ...(restart ? { restart: true as const } : {}) } });
    },
```
  - `main.ts` 2772-2774:
```ts
    this.intelligenceManager.on('suggested_answer_token', (token: string, question: string, confidence: number, replace?: boolean, cues?: string[], turnId?: number, restart?: boolean) => {
      // `cues` rides the first prose token of a stream that opened with a cue block (cue mode); `restart` (fix-1119 A) the first token of a re-asked answer.
      this.routerWiring.onToken(token, question, confidence, replace, cues, turnId, restart)
```
- [ ] **Step 4: run, expect PASS:** `npx vitest run electron/services`  (G1 still fails until Task 9; nothing else may.)
- [ ] **Step 5: commit** `fix(router): a restarted answer replaces the pipeline text without a supersede` (+ attribution).

---

### Task 7: A, part 6 — the renderer restarts the bubble in place

**Files:** `src/lib/answerMessages.ts` 151-207 (+ `answerMessages.test.ts`); `src/components/NativelyInterface.tsx` 927;
`electron/preload.ts` 788; `src/types/electron.d.ts` 199.

- [ ] **Step 1: tests** (`answerMessages.test.ts`, new describe):
```ts
describe('applyAnswerToken: fix-1119 A restart (a re-asked answer replaces the dead stream in place)', () => {
    it('M1 unkeyed: the streaming bubble\'s text and cues are replaced, not appended; no new bubble', () => {
        const prev: AnswerMessage[] = [{ id: 'a1', role: 'system', text: 'Half an ', intent: 'what_to_answer', isStreaming: true, cues: ['old'] }];
        const r1 = applyAnswerToken(prev, 'Whole', false, makeNewId(), ['new'], undefined, true);
        expect(r1).toHaveLength(1);
        expect(r1[0]).toMatchObject({ id: 'a1', text: 'Whole', cues: ['new'], isStreaming: true });
        const r2 = applyAnswerToken(prev, 'Whole', false, makeNewId(), undefined, undefined, true);
        expect(r2[0].text).toBe('Whole');
        expect(r2[0].cues).toBeUndefined();
    });

    it('M2 keyed append bubble: only the "(full answer)" bubble restarts; the Live bubble is untouched', () => {
        const live: AnswerMessage = { id: 'l1', role: 'system', text: 'Live words', intent: 'what_to_answer', isStreaming: false, turnId: 3, origin: 'live' };
        const app: AnswerMessage = { id: 'p1', role: 'system', text: 'Half ', intent: 'what_to_answer', isStreaming: true, turnId: 3, origin: 'pipeline', append: true, label: '(full answer)' };
        const meta: BubbleMeta = { turnId: 3, origin: 'pipeline', append: true };
        const r = applyAnswerToken([live, app], 'Whole', false, makeNewId(), undefined, meta, true);
        expect(r).toHaveLength(2);
        expect(r[0]).toEqual(live);
        expect(r[1]).toMatchObject({ id: 'p1', text: 'Whole', append: true });
    });

    it('control: the same token without restart appends', () => {
        const prev: AnswerMessage[] = [{ id: 'a1', role: 'system', text: 'Half an ', intent: 'what_to_answer', isStreaming: true }];
        expect(applyAnswerToken(prev, 'Whole', false, makeNewId())[0].text).toBe('Half an Whole');
    });
});
```
- [ ] **Step 2: run, expect M1/M2 FAIL:** `npx vitest run src/lib/answerMessages.test.ts -t "fix-1119"`
- [ ] **Step 3: implement.** `applyAnswerToken` gains a last parameter and two branches:
```ts
    meta?: BubbleMeta,
    // fix-1119 A: the first token of a re-asked answer — it REPLACES the text (and cues) of the bubble a plain token would append to.
    restart = false,
): AnswerMessage[] {
```
  keyed path, the non-replace branch (`const i = lastStreamingMatch(prev, meta)` …):
```ts
                updated[i] = restart
                    ? { ...prev[i], text: token, cues: cues && cues.length ? cues : undefined }
                    : { ...prev[i], text: prev[i].text + token, ...withCues };
```
  unkeyed target branch (`const target = unkeyedStreamingTarget(prev, meta)` …):
```ts
        updated[target] = restart
            ? { ...prev[target], text: token, cues: cues && cues.length ? cues : undefined }
            : { ...prev[target], text: prev[target].text + token, ...withCues };
```
  `NativelyInterface.tsx` 927: `applyAnswerToken(prev as AnswerMessage[], data.token, data.replace === true, () => Date.now().toString(), data.cues, meta, data.restart === true)`.
  `preload.ts` 788 and `electron.d.ts` 199: add `restart?: boolean;` to the token payload type after `replace?: boolean;`.
- [ ] **Step 4: run, expect PASS:** `npx vitest run src/lib/answerMessages.test.ts`
- [ ] **Step 5: commit** `fix(ui): a restarted answer replaces its bubble's text in place` (+ attribution).

---

### Task 8: F — a one-word played item no longer claims another question's answer

**Files:** `electron/test/golden/interview60.lib.mjs` (after `norm`, ~45); `interview60.metrics.mjs` (import 7, constants ~12,
claim scoring ~239); `interview60.metrics.test.ts` (two new describes at the end).

- [ ] **Step 1: tests** (append to `interview60.metrics.test.ts`):
```ts
/**
 * fix-1119 F: claim-once scored max(anchor→item, item→anchor). RH02 "Why that one?" has ONE content word (`that`), so item→anchor
 * was 1.00 against RH15's anchor ("…shipped that hurt…"), above RH15's own 0.90: RH02 took RH15's answer in every b1 run since
 * 2026-10-06 (RH02 a false double, RH15 a false race loss). Synthetic shape of 11-17 05:17:50-05:18:44.
 */
describe('claimOf: fix-1119 F — a one-word item does not claim a later long question by its single word', () => {
    const T0 = Date.parse('2026-01-01T00:00:00.000Z');
    const iso = (ms: number) => new Date(ms).toISOString();
    const run = (extraShortAnswer: boolean) => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'i60-f1119-'));
        const timeline = {
            startedAt: iso(T0 - 1000), startedMs: T0 - 1000, startDebug: 0, endDebug: 1e9, startDiag: 0, endDiag: 1e9, endedAt: iso(T0 + 200000),
            items: [
                { id: 'RH02', kind: 'spoken', level: 'followup', q: 'Why that one?', playedAt: T0, clipSecs: 1.6 },
                { id: 'RH15', kind: 'spoken', level: 'main', q: 'Tell me about a model you shipped that hurt a business metric, and what you changed afterwards.', playedAt: T0 + 45000, clipSecs: 6 },
            ],
        };
        const a = (at: number, anchor: string) => `${iso(at)} [LOG] [Main] dispatch: answer source=whisper anchor="${anchor}" verdict=match question="${anchor}"`;
        const dbg = [
            a(T0 + 5000, 'Why that one?'),
            ...(extraShortAnswer ? [a(T0 + 9000, 'Why that one?')] : []),
            `${iso(T0 + 51900)} [LOG] [Main] dispatch: mark source=whisper anchor="Tell me about a model you shipped that hurt a business metric," verdict=match question="Tell me about a model you shipped that hurt a business metric,"`,
            a(T0 + 52800, 'Tell me about a model you shipped that hurt a business metric, and what you changed afterward'),
            `${iso(T0 + 54200)} [LOG] [Main] dispatch: drop source=live anchor="Tell me about a model you shipped that hurt a business metric" verdict=match reason=stale-mark question="Tell me about a model you shipped that hurt a business metric"`,
        ];
        const diag = [`[${iso(T0 + 5001)}] route: VERBAL-TECHNICAL (selected model, filtered)`, `[${iso(T0 + 9001)}] route: VERBAL-TECHNICAL (selected model, filtered)`, `[${iso(T0 + 52801)}] route: BEHAVIORAL (Flash Lite, filtered)`];
        fs.writeFileSync(path.join(dir, 'interview60.timeline.json'), JSON.stringify(timeline));
        fs.writeFileSync(path.join(dir, 'natively_debug.log'), dbg.join('\n') + '\n');
        fs.writeFileSync(path.join(dir, 'verbal-diag.log'), diag.join('\n') + '\n');
        const m = computeRunFromFiles({ debugLog: path.join(dir, 'natively_debug.log'), diagLog: path.join(dir, 'verbal-diag.log'),
            timelinePath: path.join(dir, 'interview60.timeline.json'), answersPath: path.join(dir, 'interview60.answers.json') });
        fs.rmSync(dir, { recursive: true, force: true });
        return m;
    };
    it('RH15 keeps its own answer: no false double on RH02, no false race loss on RH15', () => {
        const m = run(false);
        const rh02 = m.items.find((i: any) => i.id === 'RH02'), rh15 = m.items.find((i: any) => i.id === 'RH15');
        expect(rh02.dispatches).toBe(1);
        expect(rh15.answered).toBe(true);
        expect(rh15.raceLoss).toBe(false);
        expect(m.surfacedMulti).toBe(0);
        expect(m.raceLosses).toBe(0);
        expect(m.answersToNobody).toBe(0);
    });
    it('control: two real answers to the one-word item are still a double', () => {
        const m = run(true);
        expect(m.items.find((i: any) => i.id === 'RH02').dispatches).toBe(2);
        expect(m.surfacedMulti).toBe(1);
    });
});

/** fix-1119 F calibration on the recorded runs (untracked; NATIVELY_RUNS_DIR points a worktree at MAIN's). */
const RUNS = process.env.NATIVELY_RUNS_DIR ?? path.join(HERE, 'interview60.runs');
const runDir = (name: string) => path.join(RUNS, name);
const haveRuns = ['2026-11-17T05-22-59-b1-final', '2026-11-11T10-01-46-b1-smoke', '2026-10-12T17-38-08-st25-smoke']
    .every((n) => fs.existsSync(path.join(runDir(n), 'natively_debug.log')));
describe.skipIf(!haveRuns)('fix-1119 F calibration on the recorded runs', () => {
    it('11-17: RH02 is no double and RH15 no race loss — 47 answered', () => {
        const m = computeRun(runDir('2026-11-17T05-22-59-b1-final'));
        expect(m.surfacedMulti).toBe(0);
        expect(m.raceLosses).toBe(0);
        expect(m.answered).toBe(47);
    });
    it('real ones still count: the EF06 double (11-11 10:01 smoke), the st25 race losses', () => {
        const s = computeRun(runDir('2026-11-11T10-01-46-b1-smoke'));
        expect(s.items.filter((i: any) => i.dispatches > 1).map((i: any) => i.id)).toEqual(['EF06']);
        const st = computeRun(runDir('2026-10-12T17-38-08-st25-smoke'));
        expect(st.items.filter((i: any) => i.raceLoss).map((i: any) => i.id)).toEqual(['ST02', 'ST03', 'ST04']);
    });
});
```
- [ ] **Step 2: run, expect the synthetic main case and the 11-17 case FAIL, the controls PASS:**
  `NATIVELY_RUNS_DIR=$MAIN/electron/test/golden/interview60.runs npx vitest run electron/test/golden/interview60.metrics.test.ts -t "fix-1119"`
- [ ] **Step 3: implement.** `interview60.lib.mjs`, after the `norm` line:
```js
/** The number of distinct content words (len > 3) — the unit `overlap` counts in. */
export const contentWordCount = (s) => norm(s).size;
```
  `interview60.metrics.mjs`: import `contentWordCount` alongside `overlap, logSince`; after `LONG_WHOLE_COVERAGE`:
```js
// fix-1119 F: the item→text direction of the claim score counts only for a played item with at least this many content words. With
// one ("Why that one?" → `that`) the overlap is 1.00 against ANY text containing that word: RH02 took RH15's answer in every b1 run
// since 2026-10-06 (a false double on RH02, a false race loss on RH15). The text→item direction still lets a short item claim its own.
const MIN_REVERSE_WORDS = 2;
```
  and in the candidate score (~239) gate both item→text terms:
```js
                .map((it) => {
                    const reverse = contentWordCount(it.q) >= MIN_REVERSE_WORDS;
                    return { it, score: Math.max(overlap(d.anchor, it.q), reverse ? overlap(it.q, d.anchor) : 0, d.question && d.verdict === 'paraphrase' ? overlap(d.question, it.q) : 0, d.question && d.verdict === 'paraphrase' && reverse ? overlap(it.q, d.question) : 0) };
                })
```
- [ ] **Step 4: run, expect all PASS (whole file, fixtures on):**
  `NATIVELY_RUNS_DIR=$MAIN/electron/test/golden/interview60.runs npx vitest run electron/test/golden/interview60.metrics.test.ts`
- [ ] **Step 5: calibrate:** set `MIN_REVERSE_WORDS = 1` → the synthetic main case and the 11-17 case must FAIL; restore. Then the
  full sweep (throwaway, `natively-lab\sp\fix-1119\f-sweep.mjs`): for every folder under `$MAIN\electron\test\golden\interview60.runs`
  that has `interview60.timeline.json`, `natively_debug.log` and `verbal-diag.log`, `computeRun` with the new module, and print per
  run `surfacedMulti`, the double ids, `raceLosses`, the race ids, `answered`, `answersToNobody`. Compare with SPEC §F.3: the only
  changes against `git show 063c7712:electron/test/golden/interview60.metrics.mjs` are RH02/RH15 (21 runs), RE15 (10-11) and RE14
  (11-11 00:07); totals doubles 65→46, race losses 45→30, to-nobody 11→11. Any other difference stops the task.
- [ ] **Step 6: commit** `fix(metrics): a one-word item no longer claims another question's answer` (+ attribution).

---

### Task 9: G1 — replay only the runs the pin was calibrated on

**Files:** `electron/services/ChipDeduper.paraphraseReplay.test.ts`.

- [ ] **Step 1: RED is today's state:** `NATIVELY_RUNS_DIR=$MAIN/electron/test/golden/interview60.runs npx vitest run electron/services/ChipDeduper.paraphraseReplay.test.ts` → FAIL, `since-10-13=704`.
- [ ] **Step 2: implement.** After `PINNED`:
```ts
// fix-1119 G1: the counts below were calibrated on the runs through 2026-11-11T10-01-46-b1-smoke (615 claims from 2026-10-13 on). A
// later run grows the totals, not the proof — 11-15 and 11-17 made it 704 and failed the pin on data alone. Re-pinning on newer runs is
// a deliberate step: move this date and the three numbers together.
const REPLAY_BEFORE = '2026-11-12';
```
  and as the first line in the loop body: `if (run >= REPLAY_BEFORE) continue;`. Update the doc comment's first PASS line to say
  "from 2026-10-13 to 2026-11-11".
- [ ] **Step 3: run, expect PASS** with `since-10-13=615` in its log line (same command).
- [ ] **Step 4: calibrate:** `REPLAY_BEFORE = '2026-11-16'` → FAIL with 657; restore.
- [ ] **Step 5: commit** `test(dedup): replay only the runs the G1 pin was calibrated on` (+ attribution).

---

### Task 10: Gates and build markers

- [ ] `npx tsc --noEmit` → 0 errors. `npx tsc -p electron/tsconfig.json --noEmit` → the same 6 pre-existing errors as Task 0, none new.
- [ ] `NATIVELY_RUNS_DIR=$MAIN/electron/test/golden/interview60.runs npx vitest run electron/services electron/llm electron/LLMHelper.verbalHedge.test.ts electron/LLMHelper.stallFallback.test.ts electron/LLMHelper.abortOnClose.test.ts electron/IntelligenceEngine.restart.test.ts electron/IntelligenceEngine.turnEvents.test.ts electron/IntelligenceEngine.cues.test.ts electron/IntelligenceEngine.answerCap.test.ts electron/test/golden/interview60.metrics.test.ts src/lib/answerMessages.test.ts`
  → all pass except failures listed as pre-existing in Task 0 (quote the summary line).
- [ ] Build in `$WT` (check the cwd first — the 2026-09-23 build-cwd trap): `npm run build:electron`, note the time.
- [ ] Markers, each must print ≥ 1 and the file mtime must be after the build start:
  ```
  grep -c "verbal re-ask:" dist-electron/electron/LLMHelper.js                       # A
  grep -c "failed before its first token" dist-electron/electron/LLMHelper.js        # B: one more than the pre-fix build's count
  grep -c "__answer_restart__" dist-electron/electron/llm/streamTaps.js              # A
  grep -c "answer restart" dist-electron/electron/llm/WhatToAnswerLLM.js             # A (the Symbol description)
  grep -c "answer restarted turn=" dist-electron/electron/IntelligenceEngine.js      # A
  grep -c "onRestart" dist-electron/electron/services/routerArbiter.js               # A
  ```
  F and G1 are not built (harness `.mjs`, a test). The renderer is served by Vite from `src/` at app start (`app:dev`): no build marker.
- [ ] Commit nothing here; report the outputs.

---

### Task 11: A live seam check on the BUILT module (calibrated)

The 2026-09-23 probe method: the built `dist-electron` under `ELECTRON_RUN_AS_NODE=1 electron.exe`, an `electron` shim via
`Module._load` with `app.getPath()` pointed into the probe folder (streamChat opens a DatabaseManager there), the real SDK, the
key read in-process by `resolveEnvKey` (prints nothing). The winner's REAL stream is cut after ~200 characters; the re-ask is real.

- [ ] **Step 1:** write `natively-lab\sp\fix-1119\probe-reask.cjs`:
```js
'use strict';
// fix-1119 A live seam: the BUILT WhatToAnswerLLM + LLMHelper, the real Gemini SDK, the hedge winner's real stream cut mid-answer.
// PowerShell: $env:ELECTRON_RUN_AS_NODE='1'; & "$MAIN\node_modules\electron\dist\electron.exe" probe-reask.cjs "<built checkout>" "$MAIN" behavioral|technical
// Prints counts only: never the key, never answer text.
const path = require('path'), fs = require('fs'), Module = require('module'), { pathToFileURL } = require('url');
const [ROOT, MAIN, ROUTE = 'behavioral'] = process.argv.slice(2);
const APPDATA = path.join(__dirname, 'probe-appdata'); fs.mkdirSync(APPDATA, { recursive: true });
const load = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return {
    app: { getPath: () => APPDATA, getName: () => 'natively-probe', getVersion: () => '0.0.0', isPackaged: false, on() {}, whenReady: () => Promise.resolve() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() },
    ipcMain: { handle() {}, on() {} }, BrowserWindow: class {},
  };
  return load.call(this, req, ...rest);
};
process.env.NATIVELY_VERBAL_HEDGE_TRIGGER_MS = '20000';   // the front wins alone: the cut stream is the winner
const RESTART = '__answer_restart__';
(async () => {
  const { resolveEnvKey } = await import(pathToFileURL(path.join(MAIN, 'electron/test/golden/interview60.lib.mjs')).href);
  const key = resolveEnvKey('GEMINI_API_KEY', process.env, MAIN);
  if (!key) { console.log('BLOCKED: GEMINI_API_KEY not found'); process.exit(2); }
  const built = (p) => require(path.join(ROOT, 'dist-electron/electron', p));
  const { LLMHelper } = built('LLMHelper.js');
  const { WhatToAnswerLLM } = built('llm/WhatToAnswerLLM.js');
  const postFix = built('llm/streamTaps.js').ANSWER_RESTART === RESTART;
  const helper = new LLMHelper(key);
  const models = helper.client.models;
  const real = models.generateContentStream.bind(models);
  const asked = []; let armed = true; let cutAt = 0;
  models.generateContentStream = async (params) => {
    asked.push(params.model);
    const stream = await real(params);
    if (!armed) return stream;
    armed = false;   // only the first request — the winner — is cut
    return (async function* () {
      let chars = 0;
      for await (const c of stream) {
        yield c;
        const t = typeof c.text === 'function' ? c.text() : c.text;
        chars += typeof t === 'string' ? t.length : 0;
        if (chars >= 200) { cutAt = chars; throw new Error('Incomplete JSON segment at the end (forced by probe)'); }
      }
    })();
  };
  const logs = []; const keep = { log: console.log, warn: console.warn, error: console.error };
  console.log = console.warn = console.error = (...a) => logs.push(a.map(String).join(' '));
  const intent = ROUTE === 'technical' ? { intent: 'general', confidence: 1, answerShape: '' } : { intent: 'behavioral', confidence: 1, answerShape: '' };
  const question = ROUTE === 'technical' ? "What's the difference between a Docker image and a container?" : 'Tell me about a time you disagreed with a teammate and how you resolved it.';
  const out = []; const cueCalls = []; const t0 = Date.now();
  try {
    for await (const c of new WhatToAnswerLLM(helper).generateStream(question, undefined, intent, undefined, false, undefined, undefined, (c) => cueCalls.push(c.length))) out.push(c);
  } catch (e) { logs.push('THREW ' + (e && e.message)); }
  Object.assign(console, keep);
  const at = out.indexOf(RESTART);
  const text = (cs) => cs.join('').replace(/__model_source:[^_]*__/g, '');
  const words = (s) => (s.match(/\S+/g) || []).length;
  const after = at < 0 ? '' : text(out.slice(at + 1));
  const r = {
    route: ROUTE, postFix, asked, cutAt, ms: Date.now() - t0,
    restarts: out.filter((c) => c === RESTART).length,
    wordsBefore: words(at < 0 ? text(out) : text(out.slice(0, at))), wordsAfter: words(after),
    afterEndsSentence: /[.!?]["')\]]?\s*$/.test(after), cueCalls,
    reaskLine: logs.some((l) => /verbal re-ask: \S+ died mid-answer .*restarted the answer, first token at \d+ms/.test(l)),
    streamFailed: logs.some((l) => l.includes('Stream failed')), noAnswerText: out.some((c) => c.includes('[No answer')),
  };
  r.valid = r.cutAt > 0 && r.wordsBefore > 0;   // the reader had seen words when the stream died
  r.pass = r.valid && r.restarts === 1 && r.wordsAfter >= 20 && r.afterEndsSentence && r.reaskLine && !r.streamFailed && !r.noAnswerText
    && asked.length === 2 && asked[0] !== asked[1];
  console.log(JSON.stringify(r));
  process.exit(r.pass ? 0 : 1);
})().catch((e) => { console.log('PROBE ERROR ' + (e && e.message)); process.exit(3); });
```
- [ ] **Step 2: calibrate on a PRE-fix build** (a known answer): run it with ROOT = a checkout built at 063c7712 (`$MAIN` if its
  `dist-electron` is that build — check its LLMHelper.js has no `verbal re-ask:`). Expected: `postFix:false`, `valid:true`,
  `restarts:0`, `streamFailed:true`, `noAnswerText:true`, `pass:false`, exit 1. If `valid:false` (cut before any visible word),
  re-run once; still invalid → raise the 200-char cut and say so.
- [ ] **Step 3: the post-fix build** (`$WT` after Task 10), both routes. Expected each: `postFix:true`, `valid:true`, `restarts:1`,
  `wordsAfter ≥ 20`, `afterEndsSentence:true`, `reaskLine:true`, `streamFailed:false`, `noAnswerText:false`,
  `asked:["gemini-3.5-flash-lite","gemini-3.1-flash-lite"]`, `cueCalls` length 2 on a cue-rule question, exit 0.
- [ ] **Step 4:** report the pre/post JSON lines side by side. Not crossed by this probe (state it): IPC, the arbiter, the renderer;
  the re-ask's deadline and failure branches live (unit-tested only); the stall race.
- [ ] 4 to 6 real Gemini lite calls in total. If the key is missing or the quota is spent, STOP and report BLOCKED (do not ship A on unit tests alone without the controller's ruling).

---

### Task 12: Review

- [ ] Fresh Opus review of the whole diff against SPEC.md and this plan (superpowers:requesting-code-review): what is missing, not
  only what is wrong. Findings through superpowers:receiving-code-review. State the full commit list of `fix/b1-1119` before any
  integration; integration (into the checkout that flies at 17:00) is the controller's decision.
