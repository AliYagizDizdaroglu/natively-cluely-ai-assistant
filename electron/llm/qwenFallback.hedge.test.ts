// SPEC-qwen-fallback Task 2: the hedge's third leg, S (stall) and E (both failed), no breaker. T2-T14 plus the unit level of T12.
// The real LLMHelper hedge (and, for the redirect and the filter chain, the real WhatToAnswerLLM) over a stubbed Gemini SDK and a
// stubbed fetch for Ollama, on a fake clock. Each test names the mutation that must turn it red.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
vi.mock('@google/genai', async () => (await import('./hedgeTestKit')).sdkModule());

import { LLMHelper, GEMINI_FLASH_MODEL, GEMINI_FLASH_FALLBACK_MODEL } from '../LLMHelper';
import { WhatToAnswerLLM, NO_ANSWER_SENTINEL } from './WhatToAnswerLLM';
import { AnswerTimeoutError } from './AnswerTimeoutError';
import { QWEN_FIRST_TOKEN_MS, QWEN_STALL_MS, stallFire, qwenBreakerReset, qwenBreakerSnapshot } from './qwenFallback';
import {
    plan, resetSdk, generateContentStream, sdkModels, captureConsole, ollamaFetch, ollamaPlan, resetOllama, chatCalls,
    type SdkStep, type OllamaStep,
} from './hedgeTestKit';

const TECHNICAL = { intent: 'general', confidence: 0.9, answerShape: '' } as any;
const MSG = 'How would you shard this?';
const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_QWEN_SHADOW', 'NATIVELY_QWEN_START_MS', 'NATIVELY_QWEN_STALL_MS', 'NATIVELY_GEMINI_THINKING_LEVEL', 'NATIVELY_VERBAL_PRIMARY_MODEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
let cons: ReturnType<typeof captureConsole>;

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T00:00:00Z'));
    for (const k of ENV) delete process.env[k];
    process.env.NATIVELY_QWEN_FALLBACK = '1';
    // fix-1202: Qwen's default start moved to 6 s. The tests below that are about something else keep the 10 s start (= the mark); the
    // 'start 6 s, mark 10 s' describe at the end of the file removes this pin.
    process.env.NATIVELY_QWEN_START_MS = '10000';
    resetSdk(); resetOllama();
    vi.stubGlobal('fetch', ollamaFetch);
    cons = captureConsole();
    qwenBreakerReset();   // the breaker is module state: a stall counted in one test must not open it for the next
    cons.lines.length = 0;
});
afterEach(() => {
    cons.restore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

const lines = () => cons.lines;
const has = (re: RegExp) => lines().some((l) => re.test(l));
const spoken = (chunks: string[]) => chunks.join('').replace(/__model_source:[^_]*__/g, '').trim();
const named = (chunks: string[]) => chunks.flatMap((c) => [...c.matchAll(/__model_source:([^_]+)__/g)].map((m) => m[1]));

type Opts = { sdk: SdkStep[]; ollama?: OllamaStep[]; images?: string[]; signal?: boolean; capMs?: number; primaryFirst?: boolean; manual?: boolean };
/** A hedge round straight through LLMHelper (the Qwen-free path of the answer is the same code). `ctl` is the answer's signal. */
function hedge(o: Opts) {
    resetSdk(); resetOllama();
    plan.push(...o.sdk); ollamaPlan.push(...(o.ollama ?? []));
    const ctl = new AbortController();
    const capMs = o.capMs ?? 30000;
    const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(capMs)), capMs);
    const gen = new LLMHelper('fake-gemini-key').streamVerbalWithGeminiFlash(
        MSG, 'SYS', o.images, o.primaryFirst ? GEMINI_FLASH_MODEL : undefined, o.primaryFirst ?? false, o.signal === false ? undefined : ctl.signal);
    const chunks: string[] = [];
    const out = { chunks, error: null as Error | null, done: false, ctl, gen };
    // manual: the test drives gen.next() itself
    const finished = o.manual ? Promise.resolve() : (async () => { try { for await (const c of gen) chunks.push(c); } catch (e) { out.error = e as Error; } out.done = true; clearTimeout(cap); })();
    return { ...out, state: out, finished, advance: (ms: number) => vi.advanceTimersByTimeAsync(ms) };
}
async function runHedge(o: Opts, advanceMs?: number) {
    const h = hedge(o);
    await h.advance(advanceMs ?? (o.capMs ?? 30000) + 1000);
    await h.finished;
    return h;
}
/** The whole answer: WhatToAnswerLLM over the same stubs (redirect round, filter chain). */
async function answer(o: { sdk: SdkStep[]; ollama?: OllamaStep[]; onCues?: (c: string[]) => void; onSuggestions?: (s: unknown[]) => void; advanceMs?: number }) {
    resetSdk(); resetOllama();
    plan.push(...o.sdk); ollamaPlan.push(...(o.ollama ?? []));
    const ctl = new AbortController();
    const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(30000)), 30000);
    const gen = new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream(MSG, undefined, TECHNICAL, undefined, false, o.onSuggestions as any, undefined, o.onCues, undefined, ctl.signal);
    const chunks: string[] = []; let error: Error | null = null;
    const finished = (async () => { try { for await (const c of gen) chunks.push(c); } catch (e) { error = e as Error; } clearTimeout(cap); })();
    await vi.advanceTimersByTimeAsync(o.advanceMs ?? 31000);
    await finished;
    return { chunks, error: error as Error | null };
}

describe('T2: S, both Gemini legs stall', () => {
    it('Qwen starts at 10 000 ms as a third leg and wins; both Gemini legs are aborted; other= names a Gemini leg', async () => {
        const h = await runHedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['Qwen answered.'] }] });
        expect(h.state.error).toBeNull();
        expect(named(h.chunks)).toEqual(['qwen-local (hedge)']);
        expect(spoken(h.chunks)).toBe('Qwen answered.');
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 10000ms$/)).toBe(true);
        expect(has(/verbal hedge: won by qwen-local at 10000ms; other=aborted$/)).toBe(true);
        expect(generateContentStream.mock.calls.map((c) => c[0].config?.abortSignal?.aborted)).toEqual([true, true]);
        expect(chatCalls().length).toBe(1);
        expect(has(/qwen leg: first token at 10000ms \(leg 0ms\)$/)).toBe(true);
    });   // mutation: no S timer, or Qwen not added to the race
    it('the start time is the constant, and NATIVELY_QWEN_START_MS moves it (the mark, NATIVELY_QWEN_STALL_MS, only counts)', async () => {
        expect(QWEN_STALL_MS).toBe(10000);
        process.env.NATIVELY_QWEN_START_MS = '4000';
        process.env.NATIVELY_QWEN_STALL_MS = '4000';
        const h = await runHedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['Qwen answered.'] }] });
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 4000ms$/)).toBe(true);
        expect(spoken(h.chunks)).toBe('Qwen answered.');
    });
});

describe('T3-T5: E, both failed', () => {
    it('T3: round-1 both 503 keeps today: the redirect runs (4 SDK calls) and no Qwen starts', async () => {
        const { chunks } = await answer({ sdk: ['error', 'error', 'error', ['Redirect back answered.']], ollama: [{ pieces: ['must not run'] }] });
        expect(sdkModels().length).toBe(4);
        expect(spoken(chunks)).toBe('Redirect back answered.');
        expect(chatCalls().length).toBe(0);
        expect(has(/qwen leg: start/)).toBe(false);
    });   // mutation: E fires on round-1 errors
    it('T4: all four legs 503: Qwen answers in the redirect round (reason=both-failed round=redirect); no sentinel', async () => {
        const { chunks } = await answer({ sdk: ['error', 'error', 'error', 'error'], ollama: [{ pieces: ['Qwen rescued it.'] }] });
        expect(spoken(chunks)).toBe('Qwen rescued it.');
        expect(chunks.join('')).not.toContain(NO_ANSWER_SENTINEL.slice(0, 12));
        expect(named(chunks).at(-1)).toBe('qwen-local (hedge)');
        expect(has(/qwen leg: start reason=both-failed round=redirect /)).toBe(true);
        expect(chatCalls().length).toBe(1);
    });   // mutation: the redirect-round E removed
    it('T5: round-1 both ended EMPTY: Qwen answers (no redirect would follow)', async () => {
        const { chunks } = await answer({ sdk: ['empty', 'empty'], ollama: [{ pieces: ['Qwen filled the gap.'] }] });
        expect(spoken(chunks)).toBe('Qwen filled the gap.');
        expect(has(/qwen leg: start reason=both-failed round=first /)).toBe(true);
        expect(sdkModels().length).toBe(2);
    });   // mutation: the empty case is excluded
});

describe('T6-T8: the leg\'s limits', () => {
    it('T6 (E): Qwen first token one ms past the deadline: aborted; the Gemini error leads to the sentinel', async () => {
        const { chunks } = await answer({ sdk: ['error', 'error', 'error', 'error'], ollama: [{ delay: QWEN_FIRST_TOKEN_MS + 1, pieces: ['too late'] }] });
        expect(has(new RegExp(`qwen leg: aborted reason=deadline ${QWEN_FIRST_TOKEN_MS}ms$`))).toBe(true);
        expect(chunks.join('')).toContain('[No answer');
        expect(chunks.join('')).not.toContain('too late');
    });   // mutation: deadline not armed
    it('T6 (S): a Gemini token that comes after the deadline abort wins', async () => {
        // back starts at 2500 and answers at 2500 + 17500 = 20000; Qwen starts at 10000, its deadline falls at 18333
        const h = await runHedge({ sdk: ['stall', { delay: 17500, chunks: ['Gemini came back.'] }], ollama: [{ delay: QWEN_FIRST_TOKEN_MS + 1, pieces: ['too late'] }] }, 25000);
        expect(has(new RegExp(`qwen leg: aborted reason=deadline ${QWEN_FIRST_TOKEN_MS}ms$`))).toBe(true);
        expect(spoken(h.chunks)).toBe('Gemini came back.');
        expect(has(/verbal hedge: won by gemini-3\.1-flash-lite at 20000ms; other=aborted$/)).toBe(true);
    });   // mutation: deadline not armed (Qwen would win at 18334)
    it('T7: a Qwen winner still streaming 8 s after its request is not aborted', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['a ', 'b ', 'c ', 'd ', 'e'], pieceGap: 2500 }], capMs: 60000 });
        await h.advance(10000 + 8500);   // request at 10000, first piece at once, 8.5 s later still streaming
        expect(h.chunks.length).toBeGreaterThan(3);
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        await h.advance(10000);
        await h.finished;
        expect(h.state.error).toBeNull();
        expect(spoken(h.chunks)).toBe('a b c d e');
    });   // mutation: deadline not cleared at the first token
    it('T8: a consumer .return() after Qwen\'s first token aborts the fetch signal', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['a ', 'b ', 'c '], neverEnds: true }], manual: true });
        const first = h.gen.next();
        await h.advance(10000);
        expect((await first).value).toBe('__model_source:qwen-local (hedge)__');
        expect((await h.gen.next()).value).toBe('a ');
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        await h.gen.return(undefined);
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        expect(has(/qwen leg: aborted reason=consumer-closed$/)).toBe(true);
    });   // mutation: no abort in finally
    it('the answer\'s cap aborts a Qwen leg that is still waiting (endOnAbort includes it)', async () => {
        const h = await runHedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 60000, pieces: ['never'] }], capMs: 12000 });
        expect(h.state.error).toBeInstanceOf(AnswerTimeoutError);
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        expect(has(/qwen leg: aborted reason=answer-aborted$/)).toBe(true);
    });   // mutation: endOnAbort without the Qwen leg
});

describe('T9-T12: Qwen never costs Gemini anything', () => {
    it.each([['1'], [undefined]])('T9 (NATIVELY_QWEN_FALLBACK=%s; unset = default ON): Ollama refused under S: a Gemini leg answering at 12 s keeps its time', async (flag) => {
        if (flag === undefined) delete process.env.NATIVELY_QWEN_FALLBACK; else process.env.NATIVELY_QWEN_FALLBACK = flag;
        const h = await runHedge({ sdk: ['stall', { delay: 9500, chunks: ['Gemini at twelve.'] }], ollama: ['refused'] }, 20000);
        expect(has(/verbal hedge: won by gemini-3\.1-flash-lite at 12000ms; other=aborted$/)).toBe(true);
        expect(spoken(h.chunks)).toBe('Gemini at twelve.');
        expect(has(/qwen leg: failed: .*ECONNREFUSED/)).toBe(true);
    });   // mutation: a Qwen error awaited or thrown (treated as the end of the race)
    it('review 4a: Qwen (started by S) still pending when Gemini wins at 12 s: its request is aborted and it logs aborted reason=lost once', async () => {
        const h = await runHedge({ sdk: ['stall', { delay: 9500, chunks: ['Gemini at twelve.'] }], ollama: [{ delay: 5000, pieces: ['late'] }] }, 20000);
        expect(has(/verbal hedge: won by gemini-3\.1-flash-lite at 12000ms; other=aborted$/)).toBe(true);
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        expect(lines().filter((l) => /qwen leg: aborted reason=lost$/.test(l)).length).toBe(1);
        expect(spoken(h.chunks)).toBe('Gemini at twelve.');
    });   // mutation: the third-leg abort loop skips Qwen
    it('review 3: a Qwen winner that goes silent after its first piece is aborted at the 60 s total bound', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['a '], neverEnds: true }], capMs: 120000 });
        await h.advance(10000 + 59999);
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        await h.advance(1);
        await h.finished;
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        expect(h.state.error).toBeTruthy();
        expect(has(/qwen leg: aborted reason=total 60000ms$/)).toBe(true);
    });   // mutation: no total timer
    it('T10: S in round 1 uses the answer\'s one Qwen allowance; the redirect round gets none', async () => {
        const { chunks } = await answer({
            sdk: [{ delay: 11000, failWith: 'got status: 503 front' }, { delay: 8500, failWith: 'got status: 503 back' }, 'error', 'error'],
            ollama: ['refused', { pieces: ['must not run'] }],
        });
        expect(chatCalls().length).toBe(1);
        expect(has(/qwen leg: skipped reason=tried want=both-failed$/)).toBe(true);
        expect(chunks.join('')).toContain('[No answer');
    });   // mutation: qwenTried removed
    it('T11: no winner under S with Qwen failed: the Gemini front\'s error is thrown, never Qwen\'s', async () => {
        const h = await runHedge({
            sdk: [{ delay: 12000, failWith: 'got status: 503 front boom' }, { delay: 9500, failWith: 'got status: 503 back boom' }],
            ollama: ['refused'],
        }, 20000);
        expect(h.state.error?.message).toBe('got status: 503 front boom');
    });   // mutation: Qwen's error thrown
    it('T12: a Gemini token at the S tick: no Qwen start', async () => {
        const h = await runHedge({ sdk: [{ delay: 10000, chunks: ['Front on the tick.'] }, 'stall'], ollama: [{ pieces: ['must not run'] }] }, 12000);
        expect(spoken(h.chunks)).toBe('Front on the tick.');
        expect(chatCalls().length).toBe(0);
        expect(has(/qwen leg: start/)).toBe(false);
        expect(has(/qwen breaker:/)).toBe(false);
    });
    it('T12 (unit): the re-check is made AT FIRE time, inside the timer callback', () => {
        const start = vi.fn();
        stallFire(() => true, start);
        expect(start).not.toHaveBeenCalled();
        stallFire(() => false, start);
        expect(start).toHaveBeenCalledTimes(1);
    });   // mutation: the re-check removed from stallFire
});

describe('T13-T14: the same filter chain', () => {
    const CUES = ['thirty gigabytes', 'int8 then shard'];
    it('T13: a Qwen answer with a cue block, **bold**, a fence and offers: cues once, offers once, clean spoken text', async () => {
        const onCues = vi.fn(), onSuggestions = vi.fn();
        const raw = '__CUES__\n1| thirty gigabytes\n2| int8 then shard\nTen million vectors take about **thirty** gigabytes.\n```python\nx = 1\n```\nQuantizing cuts it to seven and a half.\n__MORE__\n1| vnode count trade-offs\n2| hot-key handling\n';
        const { chunks } = await answer({ sdk: ['stall', 'stall'], ollama: [{ pieces: [raw.slice(0, 40), raw.slice(40, 120), raw.slice(120)] }], onCues, onSuggestions });
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(CUES);
        expect(onSuggestions).toHaveBeenCalledTimes(1);
        const text = spoken(chunks);
        expect(text).not.toMatch(/__CUES__|__MORE__|```|\*\*/);
        expect(text).toContain('Quantizing cuts it to seven and a half.');
        expect(named(chunks).at(-1)).toBe('qwen-local (hedge)');
    });   // mutation: Qwen bypasses filteredAndNamed (stripCueBlock removed from the chain)
    it('T14: Qwen dies after its cue block, before any prose: the redirect fronts 3.5-lite and the cues are not re-reported', async () => {
        const onCues = vi.fn();
        const { chunks } = await answer({
            sdk: ['stall', 'stall', ['Redirect answered.']],
            // 'The' closes the block (the cues are reported) but is still in filterCodeFences' 3-character carry when Qwen dies:
            // no filtered text was ever yielded (the existing hedgeRedirect case, with a cue block in front)
            ollama: [{ pieces: ['__CUES__\n1| thirty gigabytes\n2| int8 then shard\nThe'], error: 'qwen died' }],
            onCues,
        });
        expect(sdkModels()).toEqual([GEMINI_FLASH_FALLBACK_MODEL, GEMINI_FLASH_MODEL, GEMINI_FLASH_FALLBACK_MODEL]);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(CUES);
        expect(spoken(chunks)).toBe('Redirect answered.');
    });   // mutation: the once-guard broken (or pickFallback sending 3.1 in front)
});

describe('gates', () => {
    it('no signal (typed chat): no S, no E, no fetch; the skipped line says why', async () => {
        const h = hedge({ sdk: ['empty', 'empty'], ollama: [{ pieces: ['must not run'] }], signal: false });
        await h.advance(1000);
        await h.finished;
        expect(chatCalls().length).toBe(0);
        expect(h.chunks).toEqual([]);
        expect(lines().filter((l) => /qwen leg: skipped reason=no-signal want=both-failed$/.test(l)).length).toBe(1);
    });
    it('images: no Qwen leg under S; the skipped line says why, once', async () => {
        const h = await runHedge({ sdk: ['stall', { delay: 9500, chunks: ['Gemini at twelve.'] }], ollama: [{ pieces: ['must not run'] }], images: ['no-such-file.png'] }, 20000);
        expect(chatCalls().length).toBe(0);
        expect(lines().filter((l) => /qwen leg: skipped reason=images want=stall$/.test(l)).length).toBe(1);
        expect(spoken(h.chunks)).toBe('Gemini at twelve.');
    });
});

// fix-1202 (user ruling 2026-12-02): Qwen starts at 6 s; the breaker's stall mark stays at 10 s. Defaults: no START override here.
describe('start 6 s, mark 10 s', () => {
    const MARK = /qwen breaker: 3\.1-lite failure \d+\/3 \(stall\)$/;
    const marks = () => lines().filter((l) => MARK.test(l)).length;
    beforeEach(() => { delete process.env.NATIVELY_QWEN_START_MS; });

    it('(a) no token by 6 s: Qwen starts at 6000 (not at 5999) and no breaker failure is counted before 10 s', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 60000, pieces: ['never'] }], capMs: 60000 });
        await h.advance(5999);
        expect(chatCalls().length).toBe(0);
        expect(has(/qwen leg: start/)).toBe(false);
        await h.advance(1);
        expect(chatCalls().length).toBe(1);
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 6000ms$/)).toBe(true);
        await h.advance(3999);
        expect(marks()).toBe(0);
        await h.advance(1);
        expect(marks()).toBe(1);
        await h.advance(60000);
        await h.finished;
    });   // mutation: the start timer still at 10 s (chatCalls at 6000), or a failure counted in the 6 s callback (marks at 6000..9999)
    it('(b) a 3.1-lite token at 7 s: Qwen started at 6 s and was aborted like a losing leg; no failure is ever counted', async () => {
        const h = await runHedge({ sdk: ['stall', { delay: 4500, chunks: ['Back at seven.'] }], ollama: [{ delay: 60000, pieces: ['never'] }] }, 20000);
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 6000ms$/)).toBe(true);
        expect(has(/qwen leg: aborted reason=lost$/)).toBe(true);
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        expect(has(/verbal hedge: won by gemini-3\.1-flash-lite at 7000ms; other=aborted$/)).toBe(true);
        expect(spoken(h.chunks)).toBe('Back at seven.');
        expect(marks()).toBe(0);
        expect(has(/3\.1-lite failure/)).toBe(false);
    });   // mutation: a failure counted when Qwen starts at 6 s
    it('(c) Qwen wins at 9 s with no Gemini token: the 3.1-lite stall is still counted, once, at 10 s', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 3000, pieces: ['Qwen at nine.'] }], capMs: 60000 });
        await h.advance(9000);
        expect(has(/verbal hedge: won by qwen-local at 9000ms; other=aborted$/)).toBe(true);
        expect(marks()).toBe(0);
        await h.advance(999);
        expect(marks()).toBe(0);
        await h.advance(1);
        expect(marks()).toBe(1);
        await h.advance(30000);
        await h.finished;
        expect(marks()).toBe(1);
        expect(spoken(h.chunks)).toBe('Qwen at nine.');
    });   // mutation: the mark timer cleared when Qwen wins (0 failures), or counted at 6 s (failure before 10 s)
    it('(c2) a 3.1-lite leg that produced a token is not counted when Qwen wins earlier; a Qwen win at once (6 s) still counts the stalled one', async () => {
        const h = await runHedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['Qwen at six.'] }] }, 20000);
        expect(has(/verbal hedge: won by qwen-local at 6000ms; other=aborted$/)).toBe(true);
        expect(marks()).toBe(1);
        expect(spoken(h.chunks)).toBe('Qwen at six.');
    });
    it('(d) no token from anyone until 10 s: exactly the one failure today counts (the 3.1 back; the 3.5 front is not counted)', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 60000, pieces: ['never'] }], capMs: 20000 });
        await h.advance(9999);
        expect(marks()).toBe(0);
        await h.advance(1);
        expect(marks()).toBe(1);
        await h.advance(11000);
        await h.finished;
        expect(h.state.error).toBeInstanceOf(AnswerTimeoutError);
        expect(marks()).toBe(1);
        expect(has(/3\.1-lite failure 1\/3 \(stall\)$/)).toBe(true);
    });
    it('(f) no token and the whole answer aborted at 8 s, no Qwen winner: no failure is counted at or after 10 s', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 60000, pieces: ['never'] }], capMs: 60000 });
        await h.advance(8000);
        h.ctl.abort();
        await h.advance(20000);
        await h.finished;
        expect(marks()).toBe(0);
        expect(has(/3\.1-lite failure/)).toBe(false);
    });
    it('(d2) a Gemini token at 8 s from the 3.5 front (Qwen already started at 6 s): no failure', async () => {
        const a = await runHedge({ sdk: [{ delay: 8000, chunks: ['Front at eight.'] }, 'stall'], ollama: [{ delay: 60000, pieces: ['never'] }] }, 20000);
        expect(spoken(a.chunks)).toBe('Front at eight.');
        expect(marks()).toBe(0);
    });
    it('(e) NATIVELY_QWEN_START_MS=10000 reproduces today: start and mark both at 10 s, one Qwen leg, one failure', async () => {
        process.env.NATIVELY_QWEN_START_MS = '10000';
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 60000, pieces: ['never'] }], capMs: 60000 });
        await h.advance(9999);
        expect(chatCalls().length).toBe(0);
        expect(marks()).toBe(0);
        await h.advance(1);
        expect(chatCalls().length).toBe(1);
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 10000ms$/)).toBe(true);
        expect(marks()).toBe(1);
        await h.advance(60000);
        await h.finished;
        expect(chatCalls().length).toBe(1);
        expect(marks()).toBe(1);
    });
});

// n5-1216 item 6: NATIVELY_QWEN_START_MS=2500 (the hedge trigger) starts Qwen beside the back, with no production change; unset keeps 6000
// (the describe above). B2 (amendment A1): a back cut by an EARLY Qwen win is not evidence of a stall, so the 10 s mark counts a cut leg
// only if it was cut at 6 s or later; at start=2500 every Qwen win would otherwise count a false 3.1-lite failure.
describe('start at the trigger (NATIVELY_QWEN_START_MS=2500)', () => {
    const MARK = /qwen breaker: 3\.1-lite failure \d+\/3 \(stall\)$/;
    const marks = () => lines().filter((l) => MARK.test(l)).length;
    beforeEach(() => { process.env.NATIVELY_QWEN_START_MS = '2500'; });

    it('front and back silent: Qwen starts at 2500 ms (2501 on the fake clock: a 0 ms timer), beside the back, and wins', async () => {
        const h = await runHedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['Qwen answered.'] }] }, 20000);
        expect(has(/verbal hedge: back started at 2500ms reason=trigger/)).toBe(true);
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 2501ms$/)).toBe(true);
        expect(has(/verbal hedge: won by qwen-local at 2501ms; other=aborted$/)).toBe(true);
        expect(spoken(h.chunks)).toBe('Qwen answered.');
    });   // mutation: the start timer ignoring the env (Qwen at 6000)
    it("3.1-lite's first token before Qwen's wins; Qwen is aborted (reason=lost)", async () => {
        const h = await runHedge({ sdk: ['stall', { delay: 1000, chunks: ['Back first.'] }], ollama: [{ delay: 3000, pieces: ['never'] }] }, 20000);
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 2501ms$/)).toBe(true);
        expect(has(/qwen leg: aborted reason=lost$/)).toBe(true);
        expect(has(/verbal hedge: won by gemini-3\.1-flash-lite at 3500ms; other=aborted$/)).toBe(true);
        expect(spoken(h.chunks)).toBe('Back first.');
        expect(marks()).toBe(0);
    });
    it('a front token in the trigger tick keeps Qwen out', async () => {
        const h = await runHedge({ sdk: [{ delay: 2500, chunks: ['Front at the trigger.'] }, 'stall'], ollama: [{ pieces: ['must not run'] }] }, 20000);
        expect(spoken(h.chunks)).toBe('Front at the trigger.');
        expect(chatCalls().length).toBe(0);
        expect(has(/qwen leg: start/)).toBe(false);
    });   // two guards, each masks the other: the timer is cleared when a leg wins, and stallFire re-checks for a token at fire time
    it('a front 503 at 1000 ms starts the back at once, and Qwen at 2500 ms, not 1000', async () => {
        const h = hedge({ sdk: [{ delay: 1000, failWith: 'got status: 503 Service Unavailable' }, 'stall'], ollama: [{ delay: 60000, pieces: ['never'] }], capMs: 60000 });
        await h.advance(2499);
        expect(has(/verbal hedge: back started at 1000ms/)).toBe(true);
        expect(chatCalls().length).toBe(0);
        await h.advance(1);
        expect(chatCalls().length).toBe(1);
        expect(has(/qwen leg: start reason=stall round=first model=\S+ at 2500ms$/)).toBe(true);
        await h.advance(60000);
        await h.finished;
    });   // pins open question Q4: Qwen is timed from the answer start, not from the back
    it('B2: a Qwen win about 1.3 s into the back (3801 ms) does not count a breaker stall', async () => {
        const h = await runHedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 1300, pieces: ['Qwen at 3.8.'] }] }, 20000);
        expect(has(/verbal hedge: won by qwen-local at 3801ms; other=aborted$/)).toBe(true);
        expect(spoken(h.chunks)).toBe('Qwen at 3.8.');
        expect(marks()).toBe(0);
        expect(qwenBreakerSnapshot().count).toBe(0);
    });   // mutation: the mark counts every cut leg (today's code at start=2500)
    it('B2: a Qwen win cut at 6 s or later still counts the stalled back, once, at 10 s', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 3499, pieces: ['Qwen at six.'] }], capMs: 60000 });
        await h.advance(6000);
        expect(has(/verbal hedge: won by qwen-local at 6000ms; other=aborted$/)).toBe(true);
        expect(marks()).toBe(0);
        await h.advance(4000);
        expect(marks()).toBe(1);
        await h.advance(30000);
        await h.finished;
        expect(marks()).toBe(1);
    });   // mutation: the threshold raised above 6000, or the cut time never recorded
    it('B2: just before 6 s (5999 ms) does not count', async () => {
        const h = hedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 3498, pieces: ['Qwen just before six.'] }], capMs: 60000 });
        await h.advance(20000);
        await h.finished;
        expect(has(/verbal hedge: won by qwen-local at 5999ms/)).toBe(true);
        expect(marks()).toBe(0);
    });
    it('B2: three early Qwen wins in a row leave the breaker closed', async () => {
        for (let i = 0; i < 3; i++) {
            await runHedge({ sdk: ['stall', 'stall'], ollama: [{ delay: 1300, pieces: ['Qwen early.'] }] }, 20000);
        }
        expect(marks()).toBe(0);
        expect(qwenBreakerSnapshot()).toMatchObject({ state: 'CLOSED', count: 0 });
        // a fourth round-1 entry would flip a count of 3 to OPEN: it must stay closed and still race the real back
        await runHedge({ sdk: ['stall', { delay: 1000, chunks: ['Back is still the back.'] }], ollama: [{ delay: 60000, pieces: ['never'] }] }, 20000);
        expect(qwenBreakerSnapshot().state).toBe('CLOSED');
        expect(has(/qwen breaker: OPEN/)).toBe(false);
    });
});

describe('flag off: nothing runs', () => {
    it('both stall until the cap: no Qwen request, no qwen line (the baseline T1 pins the rest)', async () => {
        process.env.NATIVELY_QWEN_FALLBACK = '0';
        const h = await runHedge({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['must not run'] }] });
        expect(h.state.error).toBeInstanceOf(AnswerTimeoutError);
        expect(ollamaFetch).not.toHaveBeenCalled();
        expect(has(/qwen /)).toBe(false);
    });
});
