// SPEC-qwen-fallback Task 3 / T15 (the breaker), T17 (the gates still hold while OPEN). Unit level: the state machine on a fake clock, with
// every transition made at hedge ENTRY only. Hedge level: the real LLMHelper hedge over a stubbed SDK and fetch.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
vi.mock('@google/genai', async () => (await import('./hedgeTestKit')).sdkModule());

import { LLMHelper } from '../LLMHelper';
import { WhatToAnswerLLM } from './WhatToAnswerLLM';
import { AnswerTimeoutError } from './AnswerTimeoutError';
import {
    qwenBreakerReset, qwenBreakerEntry, qwenBreakerFailure, qwenBreaker31Token, qwenBreakerSnapshot, qwenTried, qwenBreakerNoteWin, qwenBreakerWindowAtEnd,
} from './qwenFallback';
import {
    plan, resetSdk, sdkModels, generateContentStream, captureConsole, ollamaFetch, ollamaPlan, resetOllama, chatCalls, type SdkStep, type OllamaStep,
} from './hedgeTestKit';

const MIN = 60_000;
const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_QWEN_SHADOW', 'NATIVELY_QWEN_BREAKER_N', 'NATIVELY_QWEN_BREAKER_MIN', 'NATIVELY_QWEN_STALL_MS', 'NATIVELY_GEMINI_THINKING_LEVEL', 'NATIVELY_VERBAL_PRIMARY_MODEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
let cons: ReturnType<typeof captureConsole>;
beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T00:00:00Z'));
    for (const k of ENV) delete process.env[k];
    process.env.NATIVELY_QWEN_FALLBACK = '1';
    resetSdk(); resetOllama();
    vi.stubGlobal('fetch', ollamaFetch);
    cons = captureConsole();
    qwenBreakerReset();
    cons.lines.length = 0;
});
afterEach(() => {
    cons.restore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});
const brk = () => cons.lines.filter((l) => l.startsWith('[LLMHelper] qwen breaker:')).map((l) => l.slice('[LLMHelper] qwen breaker: '.length));
const has = (re: RegExp) => cons.lines.some((l) => re.test(l));

describe('T15 unit: transitions happen at hedge entry, on the fake clock', () => {
    const N = 3;
    const failN = () => { for (let i = 0; i < N; i++) qwenBreakerFailure('overload'); };
    it('N counted failures: still CLOSED until the next entry; that entry opens it and its back is Qwen', () => {
        failN();
        expect(brk()).toEqual(['3.1-lite failure 1/3 (overload)', '3.1-lite failure 2/3 (overload)', '3.1-lite failure 3/3 (overload)']);
        expect(qwenBreakerSnapshot().state).toBe('CLOSED');
        expect(qwenBreakerEntry().backIsQwen).toBe(true);
        expect(brk().at(-1)).toBe('OPEN 10min');
        expect(qwenBreakerSnapshot()).toMatchObject({ state: 'OPEN', count: 0 });
    });   // mutation: the threshold never trips
    it('two failures do not open it', () => {
        qwenBreakerFailure('overload'); qwenBreakerFailure('overload');
        expect(qwenBreakerEntry().backIsQwen).toBe(false);
        expect(qwenBreakerSnapshot().state).toBe('CLOSED');
    });
    it('a 3.1 first token resets the count', () => {
        qwenBreakerFailure('overload'); qwenBreakerFailure('overload');
        qwenBreaker31Token();
        qwenBreakerFailure('overload');
        expect(qwenBreakerEntry().backIsQwen).toBe(false);
        expect(qwenBreakerSnapshot().count).toBe(1);
    });
    it('the first entry at or after OPEN + M moves to HALF-OPEN and logs the window; nothing moves on a timer', () => {
        failN(); qwenBreakerEntry();
        vi.advanceTimersByTime(30 * MIN);
        expect(qwenBreakerSnapshot().state).toBe('OPEN');   // time alone changes nothing: no entry yet
        expect(brk().filter((l) => l === 'HALF-OPEN').length).toBe(0);
        cons.lines.length = 0;
        expect(qwenBreakerEntry().backIsQwen).toBe(false);
        expect(brk()[0]).toBe('HALF-OPEN');
        expect(brk()[1]).toMatch(/^window 2026-11-25T00:00:00\.000Z -> 2026-11-25T00:30:00\.000Z answers=0 qwen-local=0 gemini=0$/);
        expect(qwenBreakerSnapshot().state).toBe('HALF-OPEN');
    });   // mutation: HALF-OPEN never reached / evaluated off the entry
    it('one entry just before OPEN + M is still OPEN; exactly at OPEN + M it is HALF-OPEN', () => {
        failN(); qwenBreakerEntry();
        vi.advanceTimersByTime(10 * MIN - 1);
        expect(qwenBreakerEntry().backIsQwen).toBe(true);
        vi.advanceTimersByTime(1);
        expect(qwenBreakerEntry().backIsQwen).toBe(false);
    });
    it('HALF-OPEN: aborted/not-started change nothing (no call at all); a counted failure re-OPENs at the next entry; a 3.1 token CLOSEs', () => {
        failN(); qwenBreakerEntry();
        vi.advanceTimersByTime(10 * MIN); qwenBreakerEntry();
        expect(qwenBreakerSnapshot().state).toBe('HALF-OPEN');
        expect(qwenBreakerEntry().backIsQwen).toBe(false);
        expect(qwenBreakerSnapshot().state).toBe('HALF-OPEN');
        qwenBreakerFailure('stall');
        expect(qwenBreakerSnapshot().state).toBe('HALF-OPEN');   // acted on at the next entry
        cons.lines.length = 0;
        expect(qwenBreakerEntry().backIsQwen).toBe(true);
        expect(brk()).toEqual(['re-OPEN 10min']);
        vi.advanceTimersByTime(10 * MIN); qwenBreakerEntry();
        cons.lines.length = 0;
        qwenBreaker31Token();
        expect(brk()).toEqual(['CLOSED']);
        expect(qwenBreakerSnapshot()).toMatchObject({ state: 'CLOSED', count: 0 });
    });   // mutation: re-OPEN / CLOSED broken
    it('Q1: entering OPEN sets the count to 0, so HALF-OPEN does not re-OPEN at its first entry', () => {
        failN(); qwenBreakerEntry();
        vi.advanceTimersByTime(10 * MIN); qwenBreakerEntry();
        cons.lines.length = 0;
        expect(qwenBreakerEntry().backIsQwen).toBe(false);
        expect(brk()).toEqual([]);
        expect(qwenBreakerSnapshot().state).toBe('HALF-OPEN');
    });   // mutation: no reset at OPEN (HALF-OPEN would re-OPEN at once)
    it('Q1: while OPEN a failure is not counted: its line says so, no second OPEN, M is not restarted', () => {
        failN(); qwenBreakerEntry();
        cons.lines.length = 0;
        for (let i = 0; i < 5; i++) qwenBreakerFailure('overload');
        expect(brk()).toEqual(Array(5).fill('3.1-lite failure (overload) (not counted: OPEN)'));
        vi.advanceTimersByTime(5 * MIN);
        expect(qwenBreakerEntry().backIsQwen).toBe(true);
        expect(brk().filter((l) => /OPEN/.test(l) && !/not counted/.test(l))).toEqual([]);
        vi.advanceTimersByTime(5 * MIN);   // OPEN + 10 min from the FIRST opening, not from the later failures
        expect(qwenBreakerEntry().backIsQwen).toBe(false);
        expect(brk().includes('HALF-OPEN')).toBe(true);
    });   // mutation: a failure while OPEN is counted (OPEN re-logged, M restarted)
    it('Q1: in HALF-OPEN the threshold is 1, not N', () => {
        failN(); qwenBreakerEntry();
        vi.advanceTimersByTime(10 * MIN); qwenBreakerEntry();
        qwenBreakerFailure('overload');
        cons.lines.length = 0;
        expect(qwenBreakerEntry().backIsQwen).toBe(true);
        expect(brk()).toEqual(['re-OPEN 10min']);
    });   // mutation: threshold N in HALF-OPEN
    it('a 3.1 first token while the breaker is OPEN does NOT close it', () => {
        failN(); qwenBreakerEntry();
        cons.lines.length = 0;
        qwenBreaker31Token();
        expect(brk()).toEqual([]);
        expect(qwenBreakerSnapshot().state).toBe('OPEN');
        expect(qwenBreakerEntry().backIsQwen).toBe(true);
    });   // mutation: a 3.1 token closes the OPEN breaker
    it('the window line counts what Qwen and Gemini won while OPEN', () => {
        failN(); qwenBreakerEntry();
        // the tally is fed by the hedge's winner line: see the hedge-level test below; here the structure
        vi.advanceTimersByTime(10 * MIN);
        cons.lines.length = 0;
        qwenBreakerEntry();
        expect(brk()[1]).toMatch(/answers=0 qwen-local=0 gemini=0$/);
    });
    it('F6a: a window still OPEN when the meeting ends prints its line once (meeting end); a later reset does not repeat it; CLOSED prints none', () => {
        qwenBreakerWindowAtEnd();
        expect(brk()).toEqual([]);
        failN(); qwenBreakerEntry();
        qwenBreakerNoteWin('qwen-local'); qwenBreakerNoteWin('gemini-3.5-flash-lite');
        vi.advanceTimersByTime(4 * MIN);
        cons.lines.length = 0;
        qwenBreakerWindowAtEnd();
        expect(brk()).toEqual(['window 2026-11-25T00:00:00.000Z -> 2026-11-25T00:04:00.000Z (meeting end) answers=2 qwen-local=1 gemini=1']);
        cons.lines.length = 0;
        qwenBreakerWindowAtEnd();
        qwenBreakerReset();
        expect(brk()).toEqual(['reset (meeting start)']);
    });   // mutation: no line at meeting end / printed twice
    it('F6a: a reset (the next meeting start) with the window still unprinted prints it before zeroing', () => {
        failN(); qwenBreakerEntry();
        qwenBreakerNoteWin('qwen-local');
        cons.lines.length = 0;
        qwenBreakerReset();
        expect(brk()).toEqual(['window 2026-11-25T00:00:00.000Z -> 2026-11-25T00:00:00.000Z (meeting end) answers=1 qwen-local=1 gemini=0', 'reset (meeting start)']);
    });   // mutation: reset zeroes silently
    it('F6b: answers= counts ANSWERS: a Qwen win that died followed by the redirect round\'s win is one answer, attributed to its last writer', () => {
        failN(); qwenBreakerEntry();
        const sig = new AbortController().signal;
        qwenBreakerNoteWin('qwen-local', sig);
        qwenBreakerNoteWin('gemini-3.5-flash-lite', sig);
        qwenBreakerNoteWin('gemini-3.5-flash-lite', new AbortController().signal);
        vi.advanceTimersByTime(10 * MIN);
        cons.lines.length = 0;
        qwenBreakerEntry();
        expect(brk()[1]).toMatch(/answers=2 qwen-local=0 gemini=2$/);
    });   // mutation: one tally per win
    it('N and M come from the environment, refused when malformed', () => {
        process.env.NATIVELY_QWEN_BREAKER_N = '2'; process.env.NATIVELY_QWEN_BREAKER_MIN = '3';
        qwenBreakerFailure('overload'); qwenBreakerFailure('overload');
        expect(qwenBreakerEntry().backIsQwen).toBe(true);
        expect(brk().at(-1)).toBe('OPEN 3min');
        vi.advanceTimersByTime(3 * MIN);
        expect(qwenBreakerEntry().backIsQwen).toBe(false);
    });
    it('reset (meeting start): count 0, CLOSED, one line', () => {
        failN(); qwenBreakerEntry();
        cons.lines.length = 0;
        qwenBreakerReset();
        expect(brk().at(-1)).toBe('reset (meeting start)');   // an OPEN window prints its line first (F6a)
        expect(qwenBreakerSnapshot()).toMatchObject({ state: 'CLOSED', count: 0 });
    });
});

// ---------- hedge level ----------
const MSG = 'How would you shard this?';
/** Per SDK call of the last round: was its request aborted. */
const generateContentStreamSignals = () => generateContentStream.mock.calls.map((c) => c[0].config?.abortSignal?.aborted);
type Round = { sdk: SdkStep[]; ollama?: OllamaStep[]; images?: string[]; signal?: boolean; advance?: number; primaryFirst?: boolean };
/** One hedge round with the answer's cap; resolves when the stream ended. */
async function round(o: Round) {
    plan.length = 0; ollamaPlan.length = 0;
    const calls0 = sdkModels().length;
    resetSdk(); resetOllama();
    plan.push(...o.sdk); ollamaPlan.push(...(o.ollama ?? []));
    const ctl = new AbortController();
    const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(30000)), 30000);
    const gen = new LLMHelper('fake-gemini-key').streamVerbalWithGeminiFlash(MSG, 'SYS', o.images, undefined, o.primaryFirst ?? false, o.signal === false ? undefined : ctl.signal);
    const chunks: string[] = []; let error: Error | null = null;
    const done = (async () => { try { for await (const c of gen) chunks.push(c); } catch (e) { error = e as Error; } clearTimeout(cap); })();
    await vi.advanceTimersByTimeAsync(o.advance ?? 12000);
    await done;
    void calls0;
    return { chunks, error: error as Error | null, ctl };
}
const ok3 = (ms: number): SdkStep => ({ delay: ms, chunks: ['Front answered.'] });
const open = async () => {   // three real 3.1 overloads, then the entry that opens
    for (let i = 0; i < 3; i++) await round({ sdk: [ok3(3000), 'error'] });
};

describe('T15 hedge: real legs feed the breaker, and OPEN swaps the back', () => {
    it('three 3.1 overloads (the back 503s) -> OPEN at the 4th entry; its hedge line and back are qwen-local', async () => {
        await open();
        expect(brk()).toEqual(['3.1-lite failure 1/3 (overload)', '3.1-lite failure 2/3 (overload)', '3.1-lite failure 3/3 (overload)']);
        cons.lines.length = 0;
        await round({ sdk: [ok3(1000)] });
        expect(brk()[0]).toBe('OPEN 10min');
        expect(has(/verbal hedge: front=gemini-3\.5-flash-lite back=qwen-local trigger=2500ms$/)).toBe(true);
    });   // mutation: failures not counted / threshold broken / the hedge line keeps the 3.1 name
    it('default ON, no Ollama (flag unset): three 3.1 overloads open the breaker; the next answer, with Qwen refused, still comes from Gemini', async () => {
        delete process.env.NATIVELY_QWEN_FALLBACK;
        await open();
        expect(brk()).toEqual(['3.1-lite failure 1/3 (overload)', '3.1-lite failure 2/3 (overload)', '3.1-lite failure 3/3 (overload)']);
        cons.lines.length = 0;
        const r = await round({ sdk: [ok3(1000)], ollama: ['refused'] });
        expect(brk()[0]).toBe('OPEN 10min');
        expect(r.error).toBeNull();
        expect(r.chunks.join('')).toContain('Front answered.');
    });
    it('OPEN, the 3.5 front wins BEFORE the trigger: other=not-started and no Qwen leg', async () => {
        await open();
        await round({ sdk: [ok3(1000)] });
        cons.lines.length = 0;
        await round({ sdk: [ok3(1000)] });
        expect(has(/verbal hedge: won by gemini-3\.5-flash-lite at 1000ms; other=not-started$/)).toBe(true);
        expect(has(/qwen leg:/)).toBe(false);
        expect(chatCalls().length).toBe(0);
    });
    it('OPEN, the 3.5 front wins AFTER the trigger: the Qwen back is other=aborted and logs aborted reason=lost [R14]', async () => {
        await open();
        await round({ sdk: [ok3(1000)] });
        cons.lines.length = 0;
        const r = await round({ sdk: [ok3(4000)], ollama: [{ delay: 20000, pieces: ['late'] }] });
        expect(has(/qwen leg: start reason=breaker-back round=first model=\S+ at 2500ms$/)).toBe(true);
        expect(has(/verbal hedge: back started at 2500ms reason=trigger$/)).toBe(true);
        expect(has(/verbal hedge: won by gemini-3\.5-flash-lite at 4000ms; other=aborted$/)).toBe(true);
        expect(has(/qwen leg: aborted reason=lost$/)).toBe(true);
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        expect(r.chunks.join('')).toContain('Front answered.');
        expect(sdkModels()).toEqual(['gemini-3.5-flash-lite']);   // no 3.1 request while OPEN
    });   // mutation: other= for the Qwen back changed / the lost leg not logged
    it('OPEN, the Qwen back wins: the answer is attributed qwen-local (hedge) and other names the front', async () => {
        await open();
        await round({ sdk: [ok3(1000)] });
        cons.lines.length = 0;
        const r = await round({ sdk: ['stall'], ollama: [{ pieces: ['Qwen as back.'] }] });
        expect(r.chunks[0]).toBe('__model_source:qwen-local (hedge)__');
        expect(has(/verbal hedge: won by qwen-local at 2500ms; other=aborted$/)).toBe(true);
    });
    it('the window line counts the answers won while OPEN, by writer', async () => {
        await open();
        await round({ sdk: [ok3(1000)] });          // OPEN opens at this entry; won by gemini
        await round({ sdk: ['stall'], ollama: [{ pieces: ['Qwen as back.'] }] });   // won by qwen-local
        await round({ sdk: [ok3(1000)] });          // won by gemini
        vi.advanceTimersByTime(10 * MIN);
        cons.lines.length = 0;
        await round({ sdk: [ok3(1000)] });
        expect(brk()[0]).toBe('HALF-OPEN');
        expect(brk()[1]).toMatch(/answers=3 qwen-local=1 gemini=2$/);
        expect(has(/verbal hedge: front=gemini-3\.5-flash-lite back=gemini-3\.1-flash-lite trigger=2500ms$/)).toBe(true);
    });   // mutation: wins not tallied
    it('HALF-OPEN: a real 3.1 first token (the back wins) CLOSEs it; a 3.1 503 re-OPENs at the next entry', async () => {
        await open();
        await round({ sdk: [ok3(1000)] });
        vi.advanceTimersByTime(10 * MIN);
        await round({ sdk: [ok3(1000)] });        // HALF-OPEN entry (3.1 not started: nothing changes)
        expect(qwenBreakerSnapshot().state).toBe('HALF-OPEN');
        await round({ sdk: ['stall', { delay: 500, chunks: ['3.1 answered.'] }] });   // the 3.1 back wins at 3000
        expect(brk().at(-1)).toBe('CLOSED');
        expect(qwenBreakerSnapshot().state).toBe('CLOSED');
    });
    it('HALF-OPEN: a 3.1 503 is counted and re-OPENs at the next entry', async () => {
        await open();
        await round({ sdk: [ok3(1000)] });
        vi.advanceTimersByTime(10 * MIN);
        await round({ sdk: [ok3(3000), 'error'] });   // HALF-OPEN entry; then the 3.1 back 503s: counted 1/3
        cons.lines.length = 0;
        await round({ sdk: [ok3(1000)] });
        expect(brk()[0]).toBe('re-OPEN 10min');
        expect(has(/back=qwen-local/)).toBe(true);
    });
    it('429 and an aborted 3.1 loser are not counted', async () => {
        for (let i = 0; i < 4; i++) await round({ sdk: [ok3(3000), { failWith: 'got status: 429 Too Many Requests' }] });
        for (let i = 0; i < 4; i++) await round({ sdk: [ok3(4000), 'stall'] });   // the 3.1 back is aborted when the front wins
        expect(brk()).toEqual([]);
        expect(qwenBreakerSnapshot()).toMatchObject({ state: 'CLOSED', count: 0 });
        expect(qwenBreakerEntry().backIsQwen).toBe(false);
    });   // mutation: 429 or an abort counted as an overload
    it('S counts a 3.1 leg that had no first token as a stall failure (each such leg)', async () => {
        await round({ sdk: ['stall', 'stall'], ollama: [{ pieces: ['Qwen at ten.'] }] });   // S at 10 s: the 3.1 back is silent -> counted
        expect(brk()).toEqual(['3.1-lite failure 1/3 (stall)']);
    });   // mutation: the S stall not counted
    it('flag off: nothing is counted, no breaker line', async () => {
        process.env.NATIVELY_QWEN_FALLBACK = '0';
        for (let i = 0; i < 5; i++) await round({ sdk: [ok3(3000), 'error'] });
        expect(brk()).toEqual([]);
        expect(qwenBreakerSnapshot().count).toBe(0);
    });   // mutation: the count is ungated
});

describe('review round 1', () => {
    const openIt = async () => { await open(); await round({ sdk: [ok3(1000)] }); cons.lines.length = 0; };

    // finding 1 (HIGH): the 3.1 back would have 503ed (today: the redirect runs); the Qwen back that fails must reach the redirect too
    it('F1: OPEN, the front ends EMPTY and the Qwen back is refused: the redirect runs and rescues the answer; no Ollama text anywhere', async () => {
        await openIt();
        plan.length = 0; resetSdk(); resetOllama();
        plan.push('empty', 'error', ['Rescued.']);
        ollamaPlan.push('refused');
        const ctl = new AbortController();
        const gen = new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream(MSG, undefined, { intent: 'general', confidence: 0.9, answerShape: '' } as any, undefined, false, undefined, undefined, undefined, undefined, ctl.signal);
        const chunks: string[] = [];
        const done = (async () => { for await (const c of gen) chunks.push(c); })();
        await vi.advanceTimersByTimeAsync(12000);
        await done;
        const text = chunks.join('');
        expect(text.replace(/__model_source:[^_]*__/g, '').trim()).toBe('Rescued.');
        expect(text).not.toMatch(/ECONNREFUSED|fetch failed/);
        expect(sdkModels().length).toBe(3);   // the front, then the redirect round's two legs
        expect(cons.lines.filter((l) => /redirecting to/.test(l)).join('\n')).not.toMatch(/ECONNREFUSED|fetch failed/);
    });   // mutation: the neutral throw removed (the answer is lost, as before the fix)

    it('F1/4b: the thrown error is a neutral Gemini-side one, never the Qwen back\'s own', async () => {
        await openIt();
        const r = await round({ sdk: ['empty'], ollama: ['refused'] });
        expect(r.error?.message).toMatch(/ended empty and the breaker back gave no answer/);
        expect(r.error?.message).not.toMatch(/ECONNREFUSED|fetch failed/);
    });   // mutation: the Qwen back's error thrown (throw b.err)

    // finding 2: one leg, one count
    it('F2: a 3.1 leg that stalled at S and then 503s is counted once (the stall), not twice', async () => {
        await round({ sdk: ['stall', { delay: 9500, failWith: 'got status: 503 late' }], ollama: ['refused'], advance: 31000 });   // the front never answers: the cap ends the round
        expect(brk()).toEqual(['3.1-lite failure 1/3 (stall)']);
    });   // mutation: the leg is counted again by its own error

    it('F2b: a stalled-then-served 3.1 leg still resets the count with its token (counting does not hide a token)', async () => {
        qwenBreakerFailure('overload'); qwenBreakerFailure('overload');
        await round({ sdk: ['stall', { delay: 9500, chunks: ['3.1 answered late.'] }], ollama: [{ delay: 20000, pieces: ['x'] }], advance: 14000 });
        expect(qwenBreakerSnapshot().count).toBe(0);
    });
});

describe('final review 1: the Qwen back dies before its first token while the front is pending', () => {
    const openIt = async () => { await open(); await round({ sdk: [ok3(1000)] }); cons.lines.length = 0; };
    const answerOnce = async (sdk: SdkStep[], ollama: OllamaStep[], advance: number) => {
        plan.length = 0; resetSdk(); resetOllama();
        plan.push(...sdk); ollamaPlan.push(...ollama);
        const ctl = new AbortController();
        const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(30000)), 30000);
        const gen = new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream(MSG, undefined, { intent: 'general', confidence: 0.9, answerShape: '' } as any, undefined, false, undefined, undefined, undefined, undefined, ctl.signal);
        const chunks: string[] = []; const st = { done: false };
        const done = (async () => { try { for await (const c of gen) chunks.push(c); } catch { /* read the chunks */ } st.done = true; clearTimeout(cap); })();
        await vi.advanceTimersByTimeAsync(advance);
        return { chunks, st, done };
    };

    it('FR1: OPEN, 3.5 stalls, the Qwen back is refused: the real 3.1 back starts at once and answers, long before the cap', async () => {
        await openIt();
        const a = await answerOnce(['stall', ['Rescued by 3.1.']], ['refused'], 5000);
        expect(a.st.done).toBe(true);   // before the 30 s cap
        await a.done;
        expect(a.chunks.join('').replace(/__model_source:[^_]*__/g, '').trim()).toBe('Rescued by 3.1.');
        expect(sdkModels()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        expect(has(/verbal hedge: back started at 2500ms reason=qwen-back-dead$/)).toBe(true);
        expect(has(/verbal hedge: won by gemini-3\.1-flash-lite at 2500ms; other=aborted$/)).toBe(true);
    });   // mutation: the real back is not started when the Qwen back dies

    it('FR1b: the Qwen back misses its first-token deadline: the real 3.1 starts then (at 2500 + 8333 ms)', async () => {
        await openIt();
        const a = await answerOnce(['stall', ['Rescued late.']], [{ delay: 20000, pieces: ['too late'] }], 12000);
        await a.done;
        expect(has(/qwen leg: aborted reason=deadline 8333ms$/)).toBe(true);
        expect(has(/verbal hedge: back started at 10833ms reason=qwen-back-dead$/)).toBe(true);
        expect(a.chunks.join('')).toContain('Rescued late.');
    });

    it('FR1c: the front then wins while the real back is pending: other= names the real back (aborted) and its request is aborted', async () => {
        await openIt();
        const h = await round({ sdk: [ok3(6000), { delay: 20000, chunks: ['3.1 too slow'] }], ollama: ['refused'], advance: 8000 });
        void h;
        expect(has(/verbal hedge: won by gemini-3\.5-flash-lite at 6000ms; other=aborted$/)).toBe(true);
        expect(generateContentStreamSignals()[1]).toBe(true);
    });   // mutation: loser/abort loop without the real back (other=failed, request left running)

    it('FR1d: the cap aborts the real back too', async () => {
        await openIt();
        const h = await round({ sdk: ['stall', 'stall'], ollama: ['refused'], advance: 31000 });
        expect(h.error).toBeInstanceOf(AnswerTimeoutError);
        expect(generateContentStreamSignals()).toEqual([true, true]);
    });   // mutation: endOnAbort without the real back

    it('FR1e: no winner: the front ends empty at 5 s and the REAL back (started when Qwen died) had errored: its Gemini error is thrown (not the neutral Qwen one)', async () => {
        await openIt();
        const h = await round({ sdk: [{ delay: 5000, chunks: [] }, { failWith: 'got status: 503 real back' }], ollama: ['refused'], advance: 8000 });
        expect(h.error?.message).toBe('got status: 503 real back');
    });   // mutation: the no-winner branch reads the Qwen back instead of the real one
});

describe('T17: the gates hold while OPEN', () => {
    const openIt = async () => { await open(); await round({ sdk: [ok3(1000)] }); cons.lines.length = 0; };
    it('typed chat (no signal): the back is 3.1, no fetch, the skipped line says why', async () => {
        await openIt();
        const r = await round({ sdk: ['stall', { delay: 500, chunks: ['3.1 answered.'] }], ollama: [{ pieces: ['must not run'] }], signal: false });
        expect(sdkModels()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        expect(chatCalls().length).toBe(0);
        expect(has(/qwen leg: skipped reason=no-signal want=breaker-back$/)).toBe(true);
        expect(has(/verbal hedge: front=gemini-3\.5-flash-lite back=gemini-3\.1-flash-lite trigger=2500ms$/)).toBe(true);
        expect(r.chunks.join('')).toContain('3.1 answered.');
    });   // mutation: the breaker back ignores the gates
    it('an image turn: the back is 3.1, no fetch, skipped reason=images want=breaker-back (once)', async () => {
        await openIt();
        await round({ sdk: ['stall', { delay: 500, chunks: ['3.1 answered.'] }], ollama: [{ pieces: ['must not run'] }], images: ['no-such-file.png'] });
        expect(sdkModels()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        expect(chatCalls().length).toBe(0);
        expect(cons.lines.filter((l) => /qwen leg: skipped reason=images want=breaker-back$/.test(l)).length).toBe(1);
    });   // mutation: the skipped line missing
    it('an answer that already used its Qwen leg: the redirect round\'s back is 3.1 (reason=tried)', async () => {
        await openIt();
        const sig = new AbortController().signal;
        qwenTried.add(sig);
        const gen = new LLMHelper('fake-gemini-key').streamVerbalWithGeminiFlash(MSG, 'SYS', undefined, undefined, false, sig);
        plan.length = 0; resetSdk(); resetOllama();
        plan.push('stall', { delay: 500, chunks: ['3.1 answered.'] });
        const chunks: string[] = [];
        const done = (async () => { for await (const c of gen) chunks.push(c); })();
        await vi.advanceTimersByTimeAsync(5000);
        await done;
        expect(has(/qwen leg: skipped reason=tried want=breaker-back$/)).toBe(true);
        expect(chatCalls().length).toBe(0);
    });
});
