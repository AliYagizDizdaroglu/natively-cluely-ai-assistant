// ollamaChatStream (Task 1): the request, T16 (never yields ''), and the unit level of T6/T7/T8 (deadline armed, cleared at the first
// piece, fetch aborted in finally).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ollamaChatStream, qwenChatBody, QwenDeadlineError, QwenTotalTimeoutError } from './qwenLocal';
import { OPTIONS, OLLAMA_CHAT } from './qwenShadow';
import { ollamaFetch, ollamaPlan, ollamaCalls, resetOllama, chatCalls } from './hedgeTestKit';

const ARGS = { model: 'm:tag', systemInstruction: 'SYS', userMessage: 'USER', firstTokenMs: 6000 };
const collect = async (gen: AsyncGenerator<string>) => { const out: string[] = []; for await (const p of gen) out.push(p); return out; };
const run = (extra: Record<string, unknown> = {}) => ollamaChatStream({ ...ARGS, fetchImpl: ollamaFetch as unknown as typeof fetch, ...extra });

beforeEach(() => { vi.useFakeTimers(); resetOllama(); });
afterEach(() => { vi.useRealTimers(); });

describe('ollamaChatStream request', () => {
    it("posts the shadow's endpoint and sampling with thinking off and the model held (keep_alive -1)", async () => {
        ollamaPlan.push({ pieces: ['Hi'] });
        await collect(run());
        const c = chatCalls()[0];
        expect(c.url).toBe(OLLAMA_CHAT);
        expect(c.body).toEqual({
            model: 'm:tag', stream: true, think: false, keep_alive: -1, options: OPTIONS,
            messages: [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'USER' }],
        });
    });
});

// er-1205 Task 1: ONE body builder, shared by the leg and the early read. numPredict is the only thing a caller may change.
describe('qwenChatBody', () => {
    const REQ = { model: 'm:tag', systemInstruction: 'SYS', userMessage: 'USER' };
    it("(a) is today's exact string, in today's key order", () => {
        expect(qwenChatBody(REQ)).toBe(
            '{"model":"m:tag","stream":true,"think":false,"keep_alive":-1,"options":{"temperature":0.7,"top_p":0.8,"top_k":20,"presence_penalty":1.5,"num_ctx":16384,"num_batch":2048,"num_predict":1024},"messages":[{"role":"system","content":"SYS"},{"role":"user","content":"USER"}]}');
    });   // mutation: num_predict moved last, or keep_alive changed
    it('(b) with numPredict 1 differs from the full body only in that one value, which occurs once', () => {
        const full = qwenChatBody(REQ);
        expect(full.split('"num_predict":1024').length - 1).toBe(1);
        expect(qwenChatBody(REQ, 1)).toBe(full.replace('"num_predict":1024', '"num_predict":1'));
        expect(qwenChatBody(REQ, 1)).not.toBe(full);
    });
    it('(c) ollamaChatStream posts exactly qwenChatBody(args), byte for byte', async () => {
        ollamaPlan.push({ pieces: ['Hi'] });
        await collect(run());
        expect(chatCalls()[0].raw).toBe(qwenChatBody(ARGS));
    });
});

describe('T16: never yields an empty piece', () => {
    it("skips '' pieces; the done line's empty content is not yielded", async () => {
        ollamaPlan.push({ pieces: ['', 'a', '', 'b'] });
        expect(await collect(run())).toEqual(['a', 'b']);
    });
    it('a stream of only empty pieces ends with nothing yielded (an empty leg)', async () => {
        ollamaPlan.push({ pieces: ['', ''] });
        expect(await collect(run())).toEqual([]);
    });
    it('reports the done figures', async () => {
        ollamaPlan.push({ pieces: ['x'] });
        const onDone = vi.fn();
        await collect(run({ onDone }));
        expect(onDone).toHaveBeenCalledWith({ promptTok: 100, promptMs: 500, evalTok: 20, evalMs: 1000, doneReason: 'stop' });
    });
});

describe('failures surface as errors', () => {
    it('refused, non-200 and an error line all throw', async () => {
        ollamaPlan.push('refused', { status: 500 }, { pieces: [], error: 'model not found' });
        await expect(collect(run())).rejects.toThrow(/ECONNREFUSED/);
        await expect(collect(run())).rejects.toThrow(/HTTP 500/);
        await expect(collect(run())).rejects.toThrow(/model not found/);
    });
});

describe('first-token deadline (unit level of T6/T7)', () => {
    it('T6: no piece by the deadline aborts the request and throws QwenDeadlineError', async () => {
        ollamaPlan.push({ delay: 20000, pieces: ['late'] });
        const settled = collect(run()).then((): unknown => null, (e: unknown): unknown => e);
        await vi.advanceTimersByTimeAsync(6001);
        const err = await settled;
        expect(err).toBeInstanceOf(QwenDeadlineError);
        expect((err as Error).message).toMatch(/6000ms/);
        expect(chatCalls()[0].signal!.aborted).toBe(true);
    });
    it('T7: the deadline is cleared at the first piece; a stream still going at 8 s is not cut', async () => {
        ollamaPlan.push({ delay: 5900, pieces: ['a', 'b', 'c', 'd', 'e'], pieceGap: 2000 });
        const got: string[] = [];
        const done = (async () => { for await (const p of run()) got.push(p); })();
        await vi.advanceTimersByTimeAsync(5900 + 8000);
        expect(got.length).toBeGreaterThanOrEqual(4);
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(10000);
        await done;
        expect(got).toEqual(['a', 'b', 'c', 'd', 'e']);
    });
});

describe('total bound (review 3): the shadow\'s 60 s', () => {
    it('pieces at 0 ms then silence: the fetch signal is aborted at 60 000 ms (not at 59 999) and the stream throws QwenTotalTimeoutError', async () => {
        ollamaPlan.push({ pieces: ['a'], neverEnds: true });
        const gen = run();
        expect((await gen.next()).value).toBe('a');
        const pending = gen.next().then((): unknown => null, (e: unknown): unknown => e);
        await vi.advanceTimersByTimeAsync(59999);
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        const err = await pending;
        expect(err).toBeInstanceOf(QwenTotalTimeoutError);
        expect((err as Error).message).toMatch(/60000ms/);
    });   // mutation: no total timer
    it('a stream that ends in time clears the timer (nothing pending after the end)', async () => {
        ollamaPlan.push({ pieces: ['a'] });
        await collect(run());
        expect(vi.getTimerCount()).toBe(0);
    });   // mutation: the total timer is not cleared in finally
});

describe('abort in finally (unit level of T8)', () => {
    it('T8: a consumer .return() after the first piece aborts the fetch signal', async () => {
        ollamaPlan.push({ pieces: ['a', 'b', 'c'], neverEnds: true });
        const gen = run();
        expect((await gen.next()).value).toBe('a');
        expect(chatCalls()[0].signal!.aborted).toBe(false);
        await gen.return(undefined);
        expect(chatCalls()[0].signal!.aborted).toBe(true);
    });
    it('the caller\'s stop signal aborts the fetch too', async () => {
        ollamaPlan.push({ pieces: ['a'], neverEnds: true });
        const stop = new AbortController();
        const gen = run({ signal: stop.signal });
        await gen.next();
        const pending = gen.next().then(() => 'ended', () => 'threw');
        stop.abort();
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        expect(await pending).toBe('threw');
    });
    it('a normal end leaves nothing running: the signal is aborted at the end too (one request at a time)', async () => {
        ollamaPlan.push({ pieces: ['a'] });
        await collect(run());
        expect(chatCalls()[0].signal!.aborted).toBe(true);
        expect(ollamaCalls.length).toBe(1);
    });
});
