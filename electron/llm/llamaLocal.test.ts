// q4-1210 Task 5: llamaChatStream, the local leg's streamed chat against llama-server (the ollamaChatStream contract). Injected fetch with
// SSE bodies; no server is started. Synthetic text only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const srv = vi.hoisted(() => ({ checkLlamaFrozen: vi.fn(async (_reason: string) => undefined), noteLlamaPromptTooLong: vi.fn() }));
vi.mock('./llamaServer', async (orig) => ({ ...(await orig<typeof import('./llamaServer')>()), ...srv }));

import { llamaChatStream, llamaBusy, countLlamaTokens, LlamaPreemptedError, LLAMA_PICTURE_GRACE_MS, LLAMA_DEFAULT_PORT, LLAMA_SAMPLING, LLAMA_SILENCE_MS } from './llamaLocal';
import { QwenDeadlineError, QwenTotalTimeoutError } from './qwenLocal';
import { QWEN_FIRST_TOKEN_MS, QWEN_TOTAL_MS } from './qwenFallback';

const enc = new TextEncoder();
const data = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const delta = (content: string | undefined, extra: Record<string, unknown> = {}) => data({ choices: [{ index: 0, delta: content === undefined ? extra : { content, ...extra } }] });
const FINAL = data({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], timings: { prompt_n: 3300, prompt_ms: 812.4, predicted_n: 41, predicted_ms: 1250.6 } });

type Call = { url: string; body: any; signal: AbortSignal | undefined };
let calls: Call[];
/** A fetch whose body streams `parts` (each a separate read), optionally with a gap between them or hanging after them. */
function sseFetch(parts: string[], opts: { gap?: number; delay?: number; hang?: boolean; status?: number } = {}): typeof fetch {
    return (async (url: string, init: RequestInit) => {
        const signal = (init.signal ?? undefined) as AbortSignal | undefined;
        calls.push({ url, body: JSON.parse(String(init.body)), signal });
        if (signal?.aborted) throw new Error('The operation was aborted');   // what a real fetch does with a dead signal
        if (opts.status) return new Response('nope', { status: opts.status });
        const sleep = (ms: number) => new Promise<void>((resolve, reject) => {
            const t = setTimeout(resolve, ms);
            signal?.addEventListener('abort', () => { clearTimeout(t); reject(new Error('The operation was aborted')); }, { once: true });
        });
        return new Response(new ReadableStream<Uint8Array>({
            async start(c) {
                try {
                    if (opts.delay) await sleep(opts.delay);
                    for (const p of parts) { c.enqueue(enc.encode(p)); if (opts.gap) await sleep(opts.gap); }
                    if (opts.hang) await new Promise<never>((_, rej) => signal?.addEventListener('abort', () => rej(new Error('The operation was aborted')), { once: true }));
                    c.close();
                } catch (e) { try { c.error(e); } catch { /* closed */ } }
            },
        }), { status: 200 });
    }) as unknown as typeof fetch;
}
const run = (fetchImpl: typeof fetch, extra: Record<string, unknown> = {}) => llamaChatStream({ systemInstruction: 'SYS', userMessage: 'USER', fetchImpl, ...extra });
const collect = async (g: AsyncGenerator<string>) => { const o: string[] = []; for await (const p of g) o.push(p); return o; };

beforeEach(() => { calls = []; srv.checkLlamaFrozen.mockClear(); });
afterEach(() => { vi.useRealTimers(); });

describe('llamaChatStream request', () => {
    it('posts exactly the q4-1206 body to 127.0.0.1:8092/v1/chat/completions', async () => {
        await collect(run(sseFetch([delta('Hi'), FINAL, 'data: [DONE]\n\n'])));
        expect(calls).toHaveLength(1);
        expect(calls[0].url).toBe('http://127.0.0.1:8092/v1/chat/completions');
        expect(calls[0].body).toEqual({
            stream: true,
            chat_template_kwargs: { enable_thinking: false, reasoning_effort: 'off' },
            temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, min_p: 0, repeat_penalty: 1.0,
            max_tokens: 1024, cache_prompt: true,
            messages: [{ role: 'system', content: 'SYS' }, { role: 'user', content: 'USER' }],
        });
        expect(LLAMA_DEFAULT_PORT).toBe(8092);
        expect(LLAMA_SAMPLING.temperature).toBe(0.7);
    });
    it('a port argument changes the URL only', async () => {
        await collect(run(sseFetch([delta('Hi'), 'data: [DONE]\n\n']), { port: 9123 }));
        expect(calls[0].url).toBe('http://127.0.0.1:9123/v1/chat/completions');
    });
});

describe('the stream', () => {
    it('yields the pieces in order, skips empty and absent deltas, never yields reasoning_content, ends at [DONE]', async () => {
        const out = await collect(run(sseFetch([
            delta('', { reasoning_content: 'hidden thought' }), delta(undefined, { reasoning_content: 'more thought' }), delta('A'), delta(''), delta(' b'), delta('c'),
            FINAL, 'data: [DONE]\n\n', delta('after done'),
        ])));
        expect(out).toEqual(['A', ' b', 'c']);
        expect(out.join('')).not.toContain('thought');
    });
    it('a line split across reads is reassembled', async () => {
        const whole = delta('Whole piece');
        const out = await collect(run(sseFetch([whole.slice(0, 20), whole.slice(20, 41), whole.slice(41), 'data: [DONE]\n\n'])));
        expect(out).toEqual(['Whole piece']);
    });
    it('a stream with only empty deltas ends with nothing yielded (an empty leg)', async () => {
        expect(await collect(run(sseFetch([delta(''), delta(''), 'data: [DONE]\n\n'])))).toEqual([]);
    });
    it('SSE comments, event lines and blank lines are ignored', async () => {
        const out = await collect(run(sseFetch([': keep-alive\n\n', 'event: message\n', delta('ok'), '\n\n', 'data: [DONE]\n\n'])));
        expect(out).toEqual(['ok']);
    });
    it('the timings and finish_reason go to onDone once, with the reasoning character count', async () => {
        const onDone = vi.fn();
        await collect(run(sseFetch([delta('', { reasoning_content: 'abcd' }), delta('x'), delta('', { reasoning_content: 'ef' }), FINAL, 'data: [DONE]\n\n']), { onDone }));
        expect(onDone).toHaveBeenCalledTimes(1);
        expect(onDone).toHaveBeenCalledWith({ promptTok: 3300, promptMs: 812, evalTok: 41, evalMs: 1251, doneReason: 'stop', reasoningChars: 6 });
    });
    it('no timings and no finish reason in the stream: onDone is not called', async () => {
        const onDone = vi.fn();
        await collect(run(sseFetch([delta('x'), 'data: [DONE]\n\n']), { onDone }));
        expect(onDone).not.toHaveBeenCalled();
    });
});

describe('failures surface as errors', () => {
    it('a non-200 throws HTTP <status>', async () => {
        await expect(collect(run(sseFetch([], { status: 503 })))).rejects.toThrow(/HTTP 503/);
    });
    it('a refused connection throws', async () => {
        const refused = (async () => { throw new Error('fetch failed: ECONNREFUSED'); }) as unknown as typeof fetch;
        await expect(collect(run(refused))).rejects.toThrow(/ECONNREFUSED/);
    });
    it('a server error line throws, in an SSE data line and as a bare JSON line', async () => {
        await expect(collect(run(sseFetch([delta('a'), data({ error: { message: 'slot busy', code: 503 } })])))).rejects.toThrow(/slot busy/);
        await expect(collect(run(sseFetch(['{"error":{"message":"bare failure"}}\n'])))).rejects.toThrow(/bare failure/);
    });
    it('a malformed data line throws', async () => {
        await expect(collect(run(sseFetch([delta('a'), 'data: {not json\n\n'])))).rejects.toThrow(/malformed/i);
    });
    it('a line that is neither SSE nor JSON throws', async () => {
        await expect(collect(run(sseFetch(['garbage line\n'])))).rejects.toThrow(/malformed/i);
    });
});

describe('deadlines and abort', () => {
    it('no piece by 8,333 ms: the request is aborted and QwenDeadlineError is thrown', async () => {
        vi.useFakeTimers();
        expect(QWEN_FIRST_TOKEN_MS).toBe(8333);
        const settled = collect(run(sseFetch([delta('late')], { delay: 20_000 }))).then((): unknown => null, (e: unknown): unknown => e);
        await vi.advanceTimersByTimeAsync(8332);
        expect(calls[0].signal!.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(2);
        const err = await settled;
        expect(err).toBeInstanceOf(QwenDeadlineError);
        expect((err as Error).message).toMatch(/8333ms/);
        expect(calls[0].signal!.aborted).toBe(true);
    });
    it('the deadline is cleared at the first piece: a stream still going at 20 s is not cut', async () => {
        vi.useFakeTimers();
        const got: string[] = [];
        const done = (async () => { for await (const p of run(sseFetch([delta('a'), delta('b'), delta('c'), delta('d'), delta('e'), 'data: [DONE]\n\n'], { delay: 8000, gap: 3000 }))) got.push(p); })();
        await vi.advanceTimersByTimeAsync(8000 + 12_000);
        expect(calls[0].signal!.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(20_000);
        await done;
        expect(got).toEqual(['a', 'b', 'c', 'd', 'e']);
    });
    it('a stream that trickles bytes but never ends: aborted at 60 000 ms (not at 59 999) and QwenTotalTimeoutError is thrown', async () => {
        vi.useFakeTimers();
        expect(QWEN_TOTAL_MS).toBe(60_000);
        const gen = run(sseFetch([delta('a'), ...Array<string>(30).fill(': keep-alive\n\n')], { gap: 3000 }));
        expect((await gen.next()).value).toBe('a');
        const pending = gen.next().then((): unknown => null, (e: unknown): unknown => e);
        await vi.advanceTimersByTimeAsync(59_999);
        expect(calls[0].signal!.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(calls[0].signal!.aborted).toBe(true);
        const err = await pending;
        expect(err).toBeInstanceOf(QwenTotalTimeoutError);
        expect((err as Error).message).toMatch(/60000ms/);
    });
    it('a normal end leaves no timer pending and the request is aborted in finally', async () => {
        vi.useFakeTimers();
        await collect(run(sseFetch([delta('a'), 'data: [DONE]\n\n'])));
        expect(vi.getTimerCount()).toBe(0);
        expect(calls[0].signal!.aborted).toBe(true);
    });
    it('a consumer .return() after the first piece aborts the request', async () => {
        const gen = run(sseFetch([delta('a'), delta('b')], { hang: true }));
        expect((await gen.next()).value).toBe('a');
        expect(calls[0].signal!.aborted).toBe(false);
        await gen.return(undefined);
        expect(calls[0].signal!.aborted).toBe(true);
    });
    it('the parent signal aborts the request, and an already-aborted parent never lets one start', async () => {
        const stop = new AbortController();
        const gen = run(sseFetch([delta('a')], { hang: true }), { signal: stop.signal });
        await gen.next();
        const pending = gen.next().then(() => 'ended', () => 'threw');
        stop.abort();
        expect(calls[0].signal!.aborted).toBe(true);
        expect(await pending).toBe('threw');
        const dead = new AbortController(); dead.abort();
        await expect(collect(run(sseFetch([delta('x')]), { signal: dead.signal }))).rejects.toThrow();
    });
});

describe('a frozen server: the leg asks llamaServer to check', () => {
    const fail = (g: Promise<unknown>) => g.then((): unknown => null, (e: unknown): unknown => e);
    it('the first-word deadline starts one check', async () => {
        vi.useFakeTimers();
        const settled = fail(collect(run(sseFetch([delta('late')], { delay: 20_000 }))));
        await vi.advanceTimersByTimeAsync(8333);
        expect(await settled).toBeInstanceOf(QwenDeadlineError);
        expect(srv.checkLlamaFrozen.mock.calls).toEqual([['missed first word']]);
    });
    it('an abort by the caller (supersede, a lost race) or a consumer .return() starts none', async () => {
        const stop = new AbortController();
        const before = fail(collect(run(sseFetch([delta('x')], { delay: 20_000 }), { signal: stop.signal })));
        stop.abort();
        expect(await before).toBeInstanceOf(Error);
        const mid = new AbortController();
        const gen = run(sseFetch([delta('a')], { hang: true }), { signal: mid.signal });
        await gen.next();
        const pending = fail(gen.next());
        mid.abort();
        expect(await pending).toBeInstanceOf(Error);
        const other = run(sseFetch([delta('a')], { hang: true }));
        await other.next();
        await other.return(undefined);
        expect(srv.checkLlamaFrozen).not.toHaveBeenCalled();
    });
    it('no bytes for 4,000 ms after the first piece (not 3,999): aborted, a check, an error that says so', async () => {
        vi.useFakeTimers();
        expect(LLAMA_SILENCE_MS).toBe(4000);
        const gen = run(sseFetch([delta('a')], { hang: true }));
        expect((await gen.next()).value).toBe('a');
        const pending = fail(gen.next());
        await vi.advanceTimersByTimeAsync(3999);
        expect(calls[0].signal!.aborted).toBe(false);
        expect(srv.checkLlamaFrozen).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(calls[0].signal!.aborted).toBe(true);
        const err = await pending;
        expect((err as Error).message).toBe('llama-server silent for 4000ms mid-answer');
        expect(err).not.toBeInstanceOf(QwenDeadlineError);
        expect(srv.checkLlamaFrozen.mock.calls).toEqual([['silence mid-answer']]);
        expect(vi.getTimerCount()).toBe(0);
    });
    it('every read restarts the timer, any bytes count: gaps of 3,999 ms never fire it', async () => {
        vi.useFakeTimers();
        const done = collect(run(sseFetch([delta('a'), ': keep-alive\n\n', delta('b'), delta('c'), 'data: [DONE]\n\n'], { gap: 3999 })));
        await vi.advanceTimersByTimeAsync(30_000);
        expect(await done).toEqual(['a', 'b', 'c']);
        expect(srv.checkLlamaFrozen).not.toHaveBeenCalled();
    });
    it('before the first piece a 6 s gap is not silence', async () => {
        vi.useFakeTimers();
        const done = collect(run(sseFetch([delta('', { reasoning_content: 'r' }), delta('a') + 'data: [DONE]\n\n'], { gap: 6000 })));
        await vi.advanceTimersByTimeAsync(20_000);
        expect(await done).toEqual(['a']);
        expect(srv.checkLlamaFrozen).not.toHaveBeenCalled();
    });
    it('a slow consumer does not fire it: the generator is parked at yield for 30 s', async () => {
        vi.useFakeTimers();
        const gen = run(sseFetch([delta('a') + delta('b'), delta('c'), 'data: [DONE]\n\n'], { gap: 1000 }));
        const got = [(await gen.next()).value];
        await vi.advanceTimersByTimeAsync(30_000);
        expect(calls[0].signal!.aborted).toBe(false);
        for (let i = 0; i < 2; i++) { const n = gen.next(); await vi.advanceTimersByTimeAsync(0); got.push((await n).value); }
        await vi.advanceTimersByTimeAsync(30_000);
        expect((await gen.next()).done).toBe(true);
        expect(got).toEqual(['a', 'b', 'c']);
        expect(srv.checkLlamaFrozen).not.toHaveBeenCalled();
    });
});

// 27 Dec 2026: pictures, and the spoken answer's priority over them (-np 1: the server does one request at a time).
describe('llamaChatStream with images', () => {
    const IMG = [{ mimeType: 'image/jpeg', data: 'QUJD' }];
    const image = (f: typeof fetch, extra: Record<string, unknown> = {}) => run(f, { images: IMG, ...extra });

    it('sends text then image_url data URIs in the user turn, with the same sampling', async () => {
        await collect(image(sseFetch([delta('Hi'), FINAL])));
        expect(calls[0].body.messages).toEqual([
            { role: 'system', content: 'SYS' },
            { role: 'user', content: [{ type: 'text', text: 'USER' }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,QUJD' } }] },
        ]);
        expect(calls[0].body).toMatchObject({ stream: true, ...LLAMA_SAMPLING });
    });

    it('a spoken request aborts a picture request before its first word, and is busy until it ends', async () => {
        const pic = image(sseFetch([], { hang: true }));
        const picDone = pic.next();
        await new Promise((r) => setImmediate(r));
        expect(llamaBusy()).toBe(false);   // a picture is not "busy with a spoken answer"
        const spoken = run(sseFetch([delta('a'), delta('b'), FINAL]));
        const first = spoken.next();
        await expect(picDone).rejects.toBeInstanceOf(LlamaPreemptedError);
        expect(calls[0].signal!.aborted).toBe(true);
        expect((await first).value).toBe('a');
        expect(llamaBusy()).toBe(true);
        await collect(spoken);
        expect(llamaBusy()).toBe(false);
    });

    it('a picture answer with text shown is left alone for 8 s, then cut, and only then is the spoken request sent', async () => {
        vi.useFakeTimers();
        expect(LLAMA_PICTURE_GRACE_MS).toBe(8000);
        const pic = image(sseFetch([delta('one')], { hang: true }));
        expect((await pic.next()).value).toBe('one');
        const spoken = collect(run(sseFetch([delta('s'), FINAL])));
        await vi.advanceTimersByTimeAsync(7_999);
        expect(calls).toHaveLength(1);
        expect(calls[0].signal!.aborted).toBe(false);
        expect(llamaBusy()).toBe(true);
        await vi.advanceTimersByTimeAsync(1);
        expect(await spoken).toEqual(['s']);
        await expect(pic.next()).rejects.toBeInstanceOf(LlamaPreemptedError);
    });

    it('a picture answer nobody pulls again is forgotten once cut: the next spoken request is sent at once', async () => {
        vi.useFakeTimers();
        await image(sseFetch([delta('one')], { hang: true })).next();
        const first = collect(run(sseFetch([delta('a'), FINAL])));
        await vi.advanceTimersByTimeAsync(8_000);
        await first;
        const spoken = run(sseFetch([delta('b'), FINAL]));
        const second = spoken.next();
        expect(calls).toHaveLength(3);
        await second;
        await spoken.return(undefined);
    });

    it('a picture answer that finishes inside the 8 s is not cut; the spoken request goes out right after it', async () => {
        const pic = image(sseFetch([delta('one'), delta('two'), FINAL], { gap: 20 }));
        expect((await pic.next()).value).toBe('one');
        const spoken = collect(run(sseFetch([delta('s'), FINAL])));
        expect(calls).toHaveLength(1);
        expect(await collect(pic)).toEqual(['two']);
        expect(await spoken).toEqual(['s']);
        expect(calls).toHaveLength(2);
    });

    it('the first-word deadline of a spoken request starts when it is sent, not while it waits', async () => {
        vi.useFakeTimers();
        const pic = image(sseFetch([delta('one')], { hang: true }));
        await pic.next();
        const spoken = collect(run(sseFetch([delta('s'), FINAL], { delay: 2000 })));   // 8,000 waiting + 2,000 > the 8,333 deadline
        await vi.advanceTimersByTimeAsync(10_000);
        expect(await spoken).toEqual(['s']);
    });

    it('a spoken request given up while waiting leaves the picture answer running', async () => {
        const ctl = new AbortController();
        const pic = image(sseFetch([delta('one'), delta('two'), FINAL], { gap: 20 }));
        await pic.next();
        const spoken = collect(run(sseFetch([delta('s')]), { signal: ctl.signal }));
        spoken.catch((): void => undefined);
        ctl.abort();
        expect(await collect(pic)).toEqual(['two']);
        await expect(spoken).rejects.toThrow('aborted');
        expect(llamaBusy()).toBe(false);
    });

    it('a picture does not abort another picture or a spoken answer', async () => {
        const spoken = run(sseFetch([delta('a'), FINAL]));
        await spoken.next();
        await collect(image(sseFetch([delta('p'), FINAL])));
        expect(calls[0].signal!.aborted).toBe(false);
        await collect(spoken);
    });

    it('busy ends when a parked spoken request is stopped by its signal, or closed by its consumer, or fails', async () => {
        const ctl = new AbortController();
        const parked = run(sseFetch([delta('a')], { hang: true }), { signal: ctl.signal });
        await parked.next();
        expect(llamaBusy()).toBe(true);
        ctl.abort();   // the hedge aborts a loser and never pulls it again
        expect(llamaBusy()).toBe(false);
        const closed = run(sseFetch([delta('a')], { hang: true }));
        await closed.next();
        await closed.return(undefined);
        expect(llamaBusy()).toBe(false);
        await expect(collect(run(sseFetch([], { status: 500 })))).rejects.toThrow('HTTP 500');
        expect(llamaBusy()).toBe(false);
    });

    it('a spoken request refused for its length is reported; a picture request and other errors are not', async () => {
        const refuse = (body: string) => (async () => new Response(body, { status: 400 })) as unknown as typeof fetch;
        const tooLong = JSON.stringify({ error: { code: 400, message: 'the request exceeds the available context size. try increasing it', type: 'exceed_context_size_error' } });
        srv.noteLlamaPromptTooLong.mockClear();
        await expect(collect(run(refuse(tooLong)))).rejects.toThrow('prompt too long for the server');
        expect(srv.noteLlamaPromptTooLong).toHaveBeenCalledTimes(1);
        await expect(collect(image(refuse(tooLong)))).rejects.toThrow('prompt too long for the server');
        await expect(collect(run(refuse('{"error":{"message":"bad request"}}')))).rejects.toThrow('HTTP 400');
        expect(srv.noteLlamaPromptTooLong).toHaveBeenCalledTimes(1);
    });

    it('countLlamaTokens: the server\'s own count; a bad answer throws', async () => {
        const f = (body: string, status = 200) => (async (url: string, init: RequestInit) => {
            calls.push({ url, body: JSON.parse(String(init.body)), signal: init.signal ?? undefined });
            return new Response(body, { status });
        }) as unknown as typeof fetch;
        expect(await countLlamaTokens('abc', { port: 9000, fetchImpl: f('{"tokens":[1,2,3]}') })).toBe(3);
        expect(calls[0].url).toBe('http://127.0.0.1:9000/tokenize');
        expect(calls[0].body).toEqual({ content: 'abc' });
        await expect(countLlamaTokens('abc', { fetchImpl: f('{}') })).rejects.toThrow(/tokenize/);
        await expect(countLlamaTokens('abc', { fetchImpl: f('x', 500) })).rejects.toThrow(/tokenize HTTP 500/);
    });
});
