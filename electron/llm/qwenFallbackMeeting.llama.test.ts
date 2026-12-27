// q4-1210 Task 8: with NATIVELY_LOCAL_LLAMA=1 the meeting scope drives llama-server instead of Ollama: start spawns it (NO Ollama request),
// end stops it, a quit kills it synchronously and is never held. OFF (the default): the Ollama path of qwenFallbackMeeting.test.ts, unchanged.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const llama = vi.hoisted(() => ({
    startLlama: vi.fn(async (..._a: unknown[]) => undefined as void), stopLlama: vi.fn(async () => undefined), killLlamaSync: vi.fn(),
    llamaState: vi.fn(() => 'off' as string), llamaWhy: vi.fn(() => ''), setLlamaCrashHandler: vi.fn((_cb: () => void) => undefined),
    setLlamaTooLongHandler: vi.fn((_cb: () => void) => undefined),
    // the real one polls the card; here the memory is back after `memory.ms`
    waitForLlamaMemory: vi.fn((_cancelled: () => boolean) => new Promise<void>((r) => setTimeout(r, 8000))),
}));
vi.mock('./llamaServer', async (orig) => ({ ...(await orig<typeof import('./llamaServer')>()), ...llama }));

import { qwenMeetingStart, qwenMeetingEnd, qwenQuitRelease, qwenBreakerFailure, qwenBreakerEntry, qwenBreakerSnapshot, qwenBreakerReset, backupBackend, setBackupForTest } from './qwenFallback';
import { captureConsole } from './hedgeTestKit';

const LLAMA = { NATIVELY_QWEN_FALLBACK: '1', NATIVELY_LOCAL_LLAMA: '1' } as NodeJS.ProcessEnv;
// q4-default: an unset llama flag is ON, so the Ollama path names its '0'.
const OLLAMA = { NATIVELY_QWEN_FALLBACK: '1', NATIVELY_LOCAL_LLAMA: '0' } as NodeJS.ProcessEnv;
const DEFAULT = { NATIVELY_QWEN_FALLBACK: '1' } as NodeJS.ProcessEnv;   // the flag UNSET: the shipped default
let cons: ReturnType<typeof captureConsole>;
const fetchStub = vi.fn(async () => new Response('{"done":true}', { status: 200 })) as unknown as typeof fetch;
beforeEach(() => {
    llama.startLlama.mockReset(); llama.startLlama.mockImplementation(async () => undefined); llama.stopLlama.mockReset(); llama.stopLlama.mockImplementation(async () => undefined); llama.killLlamaSync.mockClear(); llama.setLlamaCrashHandler.mockClear();
    llama.llamaState.mockReset(); llama.llamaState.mockReturnValue('off'); llama.llamaWhy.mockReset(); llama.llamaWhy.mockReturnValue('');
    llama.setLlamaTooLongHandler.mockClear(); llama.waitForLlamaMemory.mockClear();
    setBackupForTest('llama');
    (fetchStub as unknown as ReturnType<typeof vi.fn>).mockClear();
    cons = captureConsole();
    qwenBreakerReset();
    cons.lines.length = 0;
});
afterEach(() => { cons.restore(); });
const openIt = () => { for (let i = 0; i < 3; i++) qwenBreakerFailure('overload'); qwenBreakerEntry(); };

describe('llama ON: the meeting scope', () => {
    it('start: the breaker is reset, llama-server is started with the env, and NO Ollama request is made', async () => {
        openIt();
        expect(qwenBreakerSnapshot().state).toBe('OPEN');
        await qwenMeetingStart(LLAMA, fetchStub);
        expect(qwenBreakerSnapshot()).toMatchObject({ state: 'CLOSED', count: 0 });
        expect(llama.startLlama).toHaveBeenCalledTimes(1);
        expect(llama.startLlama).toHaveBeenCalledWith(LLAMA);
        expect(fetchStub).not.toHaveBeenCalled();
        expect(cons.lines.some((l) => /qwen warm:/.test(l))).toBe(false);
    });
    it('end: llama-server is stopped, the open breaker window is reported once, and no Ollama release is sent', async () => {
        openIt();
        cons.lines.length = 0;
        await qwenMeetingEnd(LLAMA, fetchStub);
        expect(llama.stopLlama).toHaveBeenCalledTimes(1);
        expect(fetchStub).not.toHaveBeenCalled();
        expect(cons.lines.filter((l) => /qwen breaker: window .* \(meeting end\)/.test(l))).toHaveLength(1);
        expect(cons.lines.some((l) => /qwen warm:/.test(l))).toBe(false);
    });
    it('quit: the server is killed synchronously, the quit is NOT held (false, no preventDefault), no fetch; twice is fine', () => {
        const event = { preventDefault: vi.fn() }, quit = vi.fn();
        openIt();
        cons.lines.length = 0;
        expect(qwenQuitRelease(event, quit, LLAMA, fetchStub)).toBe(false);
        expect(cons.lines.filter((l) => /qwen breaker: window .* \(meeting end\)/.test(l))).toHaveLength(1);   // L6: the open window is reported on a quit too
        expect(llama.killLlamaSync).toHaveBeenCalledTimes(1);
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(quit).not.toHaveBeenCalled();
        expect(fetchStub).not.toHaveBeenCalled();
        expect(qwenQuitRelease(event, quit, LLAMA, fetchStub)).toBe(false);
    });
    it('the fallback OFF wins: nothing at all, whatever the llama flag says', async () => {
        const env = { NATIVELY_QWEN_FALLBACK: '0', NATIVELY_LOCAL_LLAMA: '1' } as NodeJS.ProcessEnv;
        await qwenMeetingStart(env, fetchStub);
        await qwenMeetingEnd(env, fetchStub);
        expect(qwenQuitRelease({ preventDefault: vi.fn() }, vi.fn(), env, fetchStub)).toBe(false);
        expect(llama.startLlama).not.toHaveBeenCalled();
        expect(llama.stopLlama).not.toHaveBeenCalled();
        expect(llama.killLlamaSync).not.toHaveBeenCalled();
        expect(fetchStub).not.toHaveBeenCalled();
    });
});

describe('llama OFF: today\'s Ollama path', () => {
    it('start warms Ollama (one /api/generate), end releases it; llama-server is never touched', async () => {
        await qwenMeetingStart(OLLAMA, fetchStub);
        await qwenMeetingEnd(OLLAMA, fetchStub);
        expect((fetchStub as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => String(c[0]).endsWith('/api/generate'))).toHaveLength(2);   // warm + release
        expect(llama.startLlama).not.toHaveBeenCalled();
        expect(llama.stopLlama).not.toHaveBeenCalled();
    });
    it('quit with the llama flag explicit "0": the Ollama release holds the quit as before; the kill is never called', async () => {
        const event = { preventDefault: vi.fn() };
        expect(qwenQuitRelease(event, vi.fn(), OLLAMA, fetchStub)).toBe(true);
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => expect(fetchStub).toHaveBeenCalled());
        expect(llama.killLlamaSync).not.toHaveBeenCalled();
    });});


// ---------------------------------------------------------------------------------------------------------------------------
// q4-default section 3: the decision rule at a meeting start (flag UNSET = the shipped default). Order matters, so every effect is logged.
// ---------------------------------------------------------------------------------------------------------------------------
const order: string[] = [];
const ollamaFetch = (opts: { generate?: 'ok' | 'fail'; ps?: 'ok' | 'fail' } = {}) => vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    order.push(u.endsWith('/api/generate') ? (body?.keep_alive === 0 ? 'ollama:release' : 'ollama:warm') : `ollama:${u.split('/').pop()}`);
    if (u.endsWith('/api/generate') && body?.keep_alive !== 0 && opts.generate === 'fail') throw new Error('fetch failed: ECONNREFUSED');
    if (u.endsWith('/api/ps')) { if (opts.ps === 'fail') throw new Error('ps boom'); return new Response(JSON.stringify({ models: [] }), { status: 200 }); }
    return new Response('{"done":true}', { status: 200 });
}) as unknown as typeof fetch;
const backupLines = () => cons.lines.filter((l) => /local backup: /.test(l));
const settleLlama = (state: string, why = '') => llama.startLlama.mockImplementation(async () => { order.push('start'); llama.llamaState.mockReturnValue(state); llama.llamaWhy.mockReturnValue(why); });
beforeEach(() => { order.length = 0; });
const deferred = () => { let resolve!: () => void; const promise = new Promise<void>((r) => { resolve = r; }); return { promise, resolve }; };

describe('q4-default T3-T6: the backend chosen at a meeting start', () => {
    it('T3 default flag, llama ready -> "llama", ZERO Ollama requests, one `local backup: llama` line', async () => {
        settleLlama('ready');
        const f = ollamaFetch();
        await qwenMeetingStart(DEFAULT, f);
        expect(backupBackend(DEFAULT)).toBe('llama');
        expect(f).not.toHaveBeenCalled();
        expect(llama.startLlama).toHaveBeenCalledTimes(1);
        expect(backupLines()).toEqual(['[LLMHelper] local backup: llama']);
    });
    it('T4 llama UNAVAILABLE (missing model): stopLlama lands BEFORE the first Ollama request, then "ollama"; the line names why', async () => {
        settleLlama('unavailable', 'UNAVAILABLE missing model');
        llama.stopLlama.mockImplementation(async () => { order.push('stop'); });
        await qwenMeetingStart(DEFAULT, ollamaFetch());
        expect(order.slice(0, 3)).toEqual(['start', 'stop', 'ollama:warm']);
        expect(backupBackend(DEFAULT)).toBe('ollama');
        expect(backupLines()).toEqual(['[LLMHelper] local backup: ollama (llama UNAVAILABLE missing model)']);
    });
    it('T5 llama DOWN at its warm-up: the kill (stopLlama) lands before warmQwen', async () => {
        settleLlama('down', 'warm failed boom -> down');
        llama.stopLlama.mockImplementation(async () => { order.push('stop'); });
        await qwenMeetingStart(DEFAULT, ollamaFetch());
        expect(order.indexOf('stop')).toBeGreaterThan(order.indexOf('start'));
        expect(order.indexOf('stop')).toBeLessThan(order.indexOf('ollama:warm'));
        expect(backupBackend(DEFAULT)).toBe('ollama');
        expect(backupLines()).toEqual(['[LLMHelper] local backup: ollama (llama warm failed boom -> down)']);
    });
    it('T6 Ollama absent (the warm fetch errors): "none"; the NONE line names both reasons', async () => {
        settleLlama('unavailable', 'UNAVAILABLE commit 40,000+16,400 > 90% of 60,117 MB');
        await qwenMeetingStart(DEFAULT, ollamaFetch({ generate: 'fail' }));
        expect(backupBackend(DEFAULT)).toBe('none');
        expect(backupLines()).toEqual(['[LLMHelper] local backup: NONE (llama UNAVAILABLE commit 40,000+16,400 > 90% of 60,117 MB; ollama warm failed fetch failed: ECONNREFUSED)']);
    });
    it('T6b N3: /api/generate ok but /api/ps throws -> still "ollama" (ok is decided by generate alone)', async () => {
        settleLlama('unavailable', 'UNAVAILABLE missing exe');
        await qwenMeetingStart(DEFAULT, ollamaFetch({ ps: 'fail' }));
        expect(backupBackend(DEFAULT)).toBe('ollama');
        expect(backupLines()).toEqual(['[LLMHelper] local backup: ollama (llama UNAVAILABLE missing exe)']);
    });
    it('the backend is "llama" the moment a meeting starts (before any await) and with no meeting; flag "0" is always "ollama"', () => {
        setBackupForTest('ollama');
        settleLlama('ready');
        void qwenMeetingStart(DEFAULT, ollamaFetch());
        expect(backupBackend(DEFAULT)).toBe('llama');
        setBackupForTest('none');
        expect(backupBackend(OLLAMA)).toBe('ollama');
        expect(backupBackend({ NATIVELY_QWEN_FALLBACK: '0' } as NodeJS.ProcessEnv)).toBe('ollama');
    });
});

describe('q4-default T8: end and quit release only what was loaded (N3: whenever a warm-up was STARTED)', () => {
    it('backend llama: end stops llama and sends NO Ollama release', async () => {
        settleLlama('ready');
        const f = ollamaFetch();
        await qwenMeetingStart(DEFAULT, f);
        await qwenMeetingEnd(DEFAULT, f);
        expect(llama.stopLlama).toHaveBeenCalledTimes(1);
        expect(f).not.toHaveBeenCalled();
    });
    it('backend ollama: end stops llama (idempotent) AND releases Ollama once; the backend is back to "llama"', async () => {
        settleLlama('unavailable', 'UNAVAILABLE missing model');
        const f = ollamaFetch();
        await qwenMeetingStart(DEFAULT, f);
        order.length = 0;
        await qwenMeetingEnd(DEFAULT, f);
        expect(llama.stopLlama).toHaveBeenCalled();
        expect(order).toEqual(['ollama:release']);
        expect(backupBackend(DEFAULT)).toBe('llama');
        await qwenMeetingEnd(DEFAULT, f);   // a second end: nothing is loaded any more
        expect(order).toEqual(['ollama:release']);
    });
    it('backend none (the warm FAILED): end still releases Ollama (a model may be loaded)', async () => {
        settleLlama('down', 'exited code=1');
        const f = ollamaFetch({ generate: 'fail' });
        await qwenMeetingStart(DEFAULT, f);
        expect(backupBackend(DEFAULT)).toBe('none');
        order.length = 0;
        await qwenMeetingEnd(DEFAULT, f);
        expect(order).toEqual(['ollama:release']);
    });
    it('quit with the backend ollama holds the quit for the release (true, preventDefault, then quit); the kill is still called', async () => {
        settleLlama('unavailable', 'UNAVAILABLE missing model');
        const f = ollamaFetch();
        await qwenMeetingStart(DEFAULT, f);
        order.length = 0;
        const event = { preventDefault: vi.fn() }, quit = vi.fn();
        expect(qwenQuitRelease(event, quit, DEFAULT, f)).toBe(true);
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(llama.killLlamaSync).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => expect(quit).toHaveBeenCalledTimes(1));
        expect(order).toEqual(['ollama:release']);
    });
    it('T8b quit DURING the llama start: no Ollama request ever, the backend stays "llama"', async () => {
        const d = deferred();
        llama.startLlama.mockImplementation(async () => { await d.promise; llama.llamaState.mockReturnValue('unavailable'); });
        const f = ollamaFetch();
        const started = qwenMeetingStart(DEFAULT, f);
        expect(qwenQuitRelease({ preventDefault: vi.fn() }, vi.fn(), DEFAULT, f)).toBe(false);
        d.resolve();
        await started;
        expect(f).not.toHaveBeenCalled();
        expect(backupBackend(DEFAULT)).toBe('llama');
        expect(backupLines()).toEqual([]);
    });
    it('T8c end -> start during the first start: the first start result is dropped (no Ollama, no backend change, no line)', async () => {
        const a = deferred(), b = deferred();
        llama.startLlama.mockImplementationOnce(async () => { await a.promise; llama.llamaState.mockReturnValue('unavailable'); });
        llama.startLlama.mockImplementationOnce(async () => { await b.promise; llama.llamaState.mockReturnValue('ready'); });
        const f = ollamaFetch();
        const first = qwenMeetingStart(DEFAULT, f);
        await qwenMeetingEnd(DEFAULT, f);
        const second = qwenMeetingStart(DEFAULT, f);
        a.resolve();
        await first;
        expect(f).not.toHaveBeenCalled();
        expect(backupLines()).toEqual([]);
        b.resolve();
        await second;
        expect(backupBackend(DEFAULT)).toBe('llama');
        expect(backupLines()).toEqual(['[LLMHelper] local backup: llama']);
    });
    it('T8d a stale start that resolves READY after its meeting ended writes no `local backup: llama` line', async () => {
        const a = deferred();
        llama.startLlama.mockImplementationOnce(async () => { await a.promise; llama.llamaState.mockReturnValue('ready'); });
        const first = qwenMeetingStart(DEFAULT, ollamaFetch());
        await qwenMeetingEnd(DEFAULT, ollamaFetch());
        a.resolve();
        await first;
        expect(backupLines()).toEqual([]);
    });
    it('R1 a second start WITHOUT an end during a cold Ollama warm-up: the warm is aborted, and the end still releases (never both loaded, never held)', async () => {
        settleLlama('unavailable', 'UNAVAILABLE commit');
        const gate = deferred();
        const signals: AbortSignal[] = [];
        const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
            const body = init?.body ? JSON.parse(String(init.body)) : undefined;
            if (String(url).endsWith('/api/generate') && body?.keep_alive !== 0) { order.push('ollama:warm'); signals.push(init!.signal as AbortSignal); await gate.promise; }
            else order.push(String(url).endsWith('/api/generate') ? 'ollama:release' : 'ollama:ps');
            return new Response('{"done":true}', { status: 200 });
        }) as unknown as typeof fetch;
        const a = qwenMeetingStart(DEFAULT, f);
        await vi.waitFor(() => expect(order).toContain('ollama:warm'));
        settleLlama('ready');   // meeting B (no end between): llama gets ready
        const b = qwenMeetingStart(DEFAULT, f);
        expect(signals[0].aborted).toBe(true);
        gate.resolve();
        await Promise.all([a, b]);
        order.length = 0;
        await qwenMeetingEnd(DEFAULT, f);
        expect(order).toContain('ollama:release');
    });
    it('R2 end, then a quit before the end\'s release has landed: the quit is HELD for it', async () => {
        settleLlama('unavailable', 'UNAVAILABLE commit');
        const f0 = ollamaFetch();
        await qwenMeetingStart(DEFAULT, f0);
        const gate = deferred();
        const f = vi.fn(async () => { await gate.promise; return new Response('{"done":true}', { status: 200 }); }) as unknown as typeof fetch;
        const ended = qwenMeetingEnd(DEFAULT, f);
        const event = { preventDefault: vi.fn() }, quit = vi.fn();
        expect(qwenQuitRelease(event, quit, DEFAULT, f)).toBe(true);
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        gate.resolve();
        await ended;
        await vi.waitFor(() => expect(quit).toHaveBeenCalledTimes(1));
    });
    it('a meeting that ends during the OLLAMA warm-up drops the result: no line, and the release is sent (the warm was started)', async () => {
        settleLlama('unavailable', 'UNAVAILABLE missing model');
        const gate = deferred();
        const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
            const body = init?.body ? JSON.parse(String(init.body)) : undefined;
            if (String(url).endsWith('/api/generate') && body?.keep_alive !== 0) { order.push('ollama:warm'); await gate.promise; }
            else order.push(String(url).endsWith('/api/generate') ? 'ollama:release' : 'ollama:ps');
            return new Response('{"done":true}', { status: 200 });
        }) as unknown as typeof fetch;
        const started = qwenMeetingStart(DEFAULT, f);
        await vi.waitFor(() => expect(order).toContain('ollama:warm'));
        await qwenMeetingEnd(DEFAULT, f);
        gate.resolve();
        await started;
        expect(order).toContain('ollama:release');
        expect(backupBackend(DEFAULT)).toBe('llama');
        expect(backupLines()).toEqual([]);
    });
});

describe('llama ON: one restart after a mid-meeting crash', () => {
    const WHY = 'exited code=1';
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); });
    /** A meeting on llama, then the server dies: llamaServer's handler is called with the state already down. */
    async function meetingThenCrash(f: typeof fetch = ollamaFetch()) {
        settleLlama('ready');
        await qwenMeetingStart(DEFAULT, f);
        expect(llama.setLlamaCrashHandler).toHaveBeenCalledTimes(1);
        const crash = () => { llama.llamaState.mockReturnValue('down'); llama.llamaWhy.mockReturnValue(WHY); llama.setLlamaCrashHandler.mock.calls[0][0](); };
        cons.lines.length = 0;
        return { f, crash };
    }

    it('M1: one start at 8,000 ms (none at 7,999), the DOWN and `restarted after` lines, no Ollama request, the OPEN breaker stays OPEN', async () => {
        const { f, crash } = await meetingThenCrash();
        openIt();
        crash();
        expect(backupLines()).toEqual([`[LLMHelper] local backup: DOWN (llama ${WHY}); restarting once its memory is free, without the picture reader`]);
        expect(llama.waitForLlamaMemory).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(7_999);
        expect(llama.startLlama).toHaveBeenCalledTimes(1);
        settleLlama('ready');   // the restart's start clears llamaWhy: the line must quote the crash's
        await vi.advanceTimersByTimeAsync(1);
        expect(llama.startLlama).toHaveBeenCalledTimes(2);
        expect(llama.startLlama).toHaveBeenLastCalledWith({ ...DEFAULT, NATIVELY_QWEN_SCREENSHOT: '0' });
        expect(backupLines().slice(1)).toEqual([`[LLMHelper] local backup: llama (restarted after ${WHY})`]);
        expect(f).not.toHaveBeenCalled();
        expect(backupBackend(DEFAULT)).toBe('llama');
        expect(qwenBreakerSnapshot().state).toBe('OPEN');
    });
    // 27 Dec 2026 (review F1): whatever the first load did, the restart comes up without the reader; the next meeting has it again.
    it('the restart never tries the reader again, also for a server that had started without it', async () => {
        const { f, crash } = await meetingThenCrash();
        crash();
        settleLlama('ready');
        await vi.advanceTimersByTimeAsync(8_000);
        expect(llama.startLlama).toHaveBeenLastCalledWith({ ...DEFAULT, NATIVELY_QWEN_SCREENSHOT: '0' });
        await qwenMeetingEnd(DEFAULT, f);
        await qwenMeetingStart(DEFAULT, f);
        expect(llama.startLlama).toHaveBeenLastCalledWith(DEFAULT);
    });
    it('switch "0": the restart gets the env as it is and the line says nothing about a reader', async () => {
        const env = { ...DEFAULT, NATIVELY_QWEN_SCREENSHOT: '0' };
        settleLlama('ready');
        await qwenMeetingStart(env, ollamaFetch());
        cons.lines.length = 0;
        llama.llamaState.mockReturnValue('down'); llama.llamaWhy.mockReturnValue(WHY); llama.setLlamaCrashHandler.mock.calls[0][0]();
        expect(backupLines()).toEqual([`[LLMHelper] local backup: DOWN (llama ${WHY}); restarting once its memory is free`]);
        settleLlama('ready');
        await vi.advanceTimersByTimeAsync(8_000);
        expect(llama.startLlama).toHaveBeenLastCalledWith(env);
    });
    it('a spoken prompt too long: the server is stopped and loaded again without the reader, and a crash after that still gets its restart', async () => {
        const { f, crash } = await meetingThenCrash();
        const tooLong = llama.setLlamaTooLongHandler.mock.calls[0][0];
        llama.stopLlama.mockClear();
        tooLong();
        await vi.advanceTimersByTimeAsync(0);
        expect(llama.stopLlama).toHaveBeenCalledTimes(1);
        settleLlama('ready');
        await vi.advanceTimersByTimeAsync(8_000);
        expect(llama.startLlama).toHaveBeenLastCalledWith({ ...DEFAULT, NATIVELY_QWEN_SCREENSHOT: '0' });
        expect(backupLines()).toEqual([
            '[LLMHelper] local backup: a spoken prompt was too long for the context with the picture reader; reloading without it',
            '[LLMHelper] local backup: llama (reloaded without the picture reader)',
        ]);
        crash();
        await vi.advanceTimersByTimeAsync(8_000);
        expect(llama.startLlama).toHaveBeenCalledTimes(3);
        expect(f).not.toHaveBeenCalled();
    });
    it('a meeting that ends during the reload starts nothing', async () => {
        const { f } = await meetingThenCrash();
        llama.setLlamaTooLongHandler.mock.calls[0][0]();
        await vi.advanceTimersByTimeAsync(1_000);
        await qwenMeetingEnd(DEFAULT, f);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(llama.startLlama).toHaveBeenCalledTimes(1);
    });
    it('M2: an end during the wait: no second start', async () => {
        const { f, crash } = await meetingThenCrash();
        crash();
        await vi.advanceTimersByTimeAsync(4_000);
        await qwenMeetingEnd(DEFAULT, f);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(llama.startLlama).toHaveBeenCalledTimes(1);
    });
    it('M2: a quit during the wait: no second start', async () => {
        const { f, crash } = await meetingThenCrash();
        crash();
        await vi.advanceTimersByTimeAsync(4_000);
        qwenQuitRelease({ preventDefault: vi.fn() }, vi.fn(), DEFAULT, f);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(llama.startLlama).toHaveBeenCalledTimes(1);
    });
    it('M3: a new meeting during the wait: 2 starts in total, not 3', async () => {
        const { f, crash } = await meetingThenCrash();
        crash();
        await vi.advanceTimersByTimeAsync(4_000);
        settleLlama('ready');
        await qwenMeetingStart(DEFAULT, f);
        await vi.advanceTimersByTimeAsync(10_000);
        expect(llama.startLlama).toHaveBeenCalledTimes(2);
    });
    it('M4: an end during the restart load: no `local backup:` line after it', async () => {
        const { f, crash } = await meetingThenCrash();
        crash();
        const load = deferred();
        llama.startLlama.mockImplementationOnce(async () => { await load.promise; llama.llamaState.mockReturnValue('ready'); });
        await vi.advanceTimersByTimeAsync(8_000);
        expect(llama.startLlama).toHaveBeenCalledTimes(2);
        await qwenMeetingEnd(DEFAULT, f);
        cons.lines.length = 0;
        load.resolve();
        await vi.advanceTimersByTimeAsync(0);
        expect(backupLines()).toEqual([]);
    });
    it('M5: a refused restart: the NONE line names why, no Ollama request, the handler was registered once', async () => {
        const { f, crash } = await meetingThenCrash();
        crash();
        settleLlama('unavailable', 'UNAVAILABLE vram free 9,800 < 13,900 MiB');
        await vi.advanceTimersByTimeAsync(8_000);
        expect(backupLines().slice(1)).toEqual(['[LLMHelper] local backup: NONE (llama restart failed: UNAVAILABLE vram free 9,800 < 13,900 MiB)']);
        expect(f).not.toHaveBeenCalled();
        expect(llama.setLlamaCrashHandler).toHaveBeenCalledTimes(1);
    });
    it('M6: an Ollama-chosen meeting never registers the handler', async () => {
        settleLlama('unavailable', 'UNAVAILABLE missing model');
        await qwenMeetingStart(DEFAULT, ollamaFetch());
        expect(backupBackend(DEFAULT)).toBe('ollama');
        expect(llama.setLlamaCrashHandler).not.toHaveBeenCalled();
    });
});
