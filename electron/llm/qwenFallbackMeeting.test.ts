// SPEC-qwen-fallback T20 (and T1's meeting-scope part): at startMeeting the flag-on app resets the breaker and fires ONE warm request;
// at endMeeting it fires ONE unload; with the flag off it does nothing at all: no fetch, no breaker line, no warm line.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
    qwenMeetingStart, qwenMeetingEnd, qwenBreakerFailure, qwenBreakerEntry, qwenBreakerSnapshot, qwenBreakerReset, QWEN_WARMUP_TIMEOUT_MS,
    qwenMeetingOpen, qwenWarming, qwenWarmOk, qwenQuitRelease,
} from './qwenFallback';
import { QWEN_SHADOW_DEFAULT_MODEL, OPTIONS } from './qwenShadow';
import { ollamaChatStream } from './qwenLocal';
import { captureConsole } from './hedgeTestKit';

let cons: ReturnType<typeof captureConsole>;
type Call = { url: string; method: string; body: any; signal?: AbortSignal };
const calls: Call[] = [];
const MODEL = QWEN_SHADOW_DEFAULT_MODEL;
let mode: 'ok' | 'down' | 'hang' = 'ok';
const fetchStub = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    calls.push({ url: u, method: init?.method ?? 'GET', body: init?.body ? JSON.parse(String(init.body)) : undefined, signal: init?.signal as AbortSignal | undefined });
    if (mode === 'down') throw new Error('fetch failed: ECONNREFUSED');
    if (mode === 'hang') return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('The operation was aborted')), { once: true }));
    if (u.endsWith('/api/ps')) return new Response(JSON.stringify({ models: [{ name: MODEL, size: 14131511950, size_vram: 14131511950 }] }), { status: 200 });
    return new Response('{"done":true}', { status: 200 });
}) as unknown as typeof fetch;

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T00:00:00Z'));
    calls.length = 0; mode = 'ok'; (fetchStub as unknown as ReturnType<typeof vi.fn>).mockClear();
    cons = captureConsole();
    qwenBreakerReset();   // module state from the previous test
    cons.lines.length = 0;
});
afterEach(() => { cons.restore(); vi.useRealTimers(); });

const ON = { NATIVELY_QWEN_FALLBACK: '1' };
const OFF = { NATIVELY_QWEN_FALLBACK: '0' };
const lines = () => cons.lines;
const openIt = () => { for (let i = 0; i < 3; i++) qwenBreakerFailure('overload'); qwenBreakerEntry(); };

describe('T20: meeting scope', () => {
    it('start, flag on: the breaker is reset and exactly one warm request holds the model; then /api/ps; one ok line with the VRAM', async () => {
        qwenBreakerReset(); openIt();
        expect(qwenBreakerSnapshot().state).toBe('OPEN');
        cons.lines.length = 0;
        await qwenMeetingStart(ON, fetchStub);
        expect(qwenBreakerSnapshot()).toMatchObject({ state: 'CLOSED', count: 0 });
        const gens = calls.filter((c) => c.url.endsWith('/api/generate'));
        expect(gens.length).toBe(1);
        expect(gens[0].method).toBe('POST');
        // no prompt: it loads the model and says nothing. The runner options are the legs' own (same object): Ollama RELOADS the model when a
        // request's runner options (num_ctx, num_batch) differ from the loaded runner's, and an aborted leg then cancels that reload, forever
        // (the 2026-11-25 drill smoke: every leg hit its deadline).
        expect(gens[0].body).toEqual({ model: MODEL, keep_alive: -1, options: OPTIONS });
        expect(calls.filter((c) => c.url.endsWith('/api/ps')).length).toBe(1);
        expect(lines()[0]).toMatch(/^\[LLMHelper\] qwen breaker: window \S+ -> \S+ \(meeting end\) answers=0 qwen-local=0 gemini=0$/);   // the breaker was OPEN: reported before the reset
        expect(lines().slice(1)).toEqual([
            '[LLMHelper] qwen breaker: reset (meeting start)',
            `[LLMHelper] qwen warm: ok 0ms vram=${Math.round(14131511950 / 1048576)}`,
        ]);
    });   // mutation: warm-up missing / the reset missing
    it('the warm-up\'s runner options deep-equal the options a leg actually sends (so the runner is not reloaded on the first leg)', async () => {
        await qwenMeetingStart(ON, fetchStub);
        const warmOptions = calls.find((c) => c.url.endsWith('/api/generate'))!.body.options;
        const legCalls: any[] = [];
        const legFetch = (async (u: string, i?: RequestInit) => { legCalls.push(JSON.parse(String(i!.body))); return new Response('{"done":true}\n', { status: 200 }); }) as unknown as typeof fetch;
        for await (const _ of ollamaChatStream({ model: MODEL, systemInstruction: 's', userMessage: 'u', fetchImpl: legFetch })) { /* nothing yielded */ }
        expect(legCalls[0].options).toEqual(warmOptions);
        expect(warmOptions).toEqual(OPTIONS);   // and they are the shadow's exported object (the source passes it, not a copy that can drift)
        expect(fs.readFileSync(path.join(__dirname, 'qwenFallback.ts'), 'utf8')).toMatch(/keep_alive: -1, options: OPTIONS \}/);
    });   // mutation: the warm-up drops the options
    it('end, flag on: exactly one unload (keep_alive 0) and one line', async () => {
        await qwenMeetingEnd(ON, fetchStub);
        expect(calls.length).toBe(1);
        expect(calls[0].url).toMatch(/\/api\/generate$/);
        expect(calls[0].body).toEqual({ model: MODEL, keep_alive: 0 });
        expect(lines()).toEqual(['[LLMHelper] qwen warm: released']);
    });   // mutation: unload missing
    it('flag off (value 0): 0 fetches at start and at end, no qwen breaker/warm line, the breaker is left alone', async () => {
        qwenBreakerReset(); openIt();
        cons.lines.length = 0;
        for (const env of [OFF, { NATIVELY_QWEN_FALLBACK: ' 0 ' }]) {
            await qwenMeetingStart(env, fetchStub);
            await qwenMeetingEnd(env, fetchStub);
        }
        expect(fetchStub).not.toHaveBeenCalled();
        expect(lines()).toEqual([]);
        expect(qwenBreakerSnapshot().state).toBe('OPEN');
    });   // mutation: warm-up/unload/reset ungated
    it('review 5b: a warm-up still loading when the meeting ends is aborted BEFORE the release request is sent', async () => {
        mode = 'hang';
        const warm = qwenMeetingStart(ON, fetchStub);
        await vi.advanceTimersByTimeAsync(1000);
        expect(calls[0].signal!.aborted).toBe(false);
        mode = 'ok';
        const warmSignalWhenReleaseSent: boolean[] = [];
        const orig = fetchStub as unknown as (u: string, i?: RequestInit) => Promise<Response>;
        const spyFetch = (async (u: string, i?: RequestInit) => { warmSignalWhenReleaseSent.push(calls[0].signal!.aborted); return orig(u, i); }) as unknown as typeof fetch;
        await qwenMeetingEnd(ON, spyFetch);
        await warm;
        expect(warmSignalWhenReleaseSent).toEqual([true]);
        expect(calls[1].body).toEqual({ model: MODEL, keep_alive: 0 });
    });   // mutation: the warm-up is not aborted at meeting end
    it('review 6a: qwenMeetingEnd prints the still-OPEN window once', async () => {
        qwenBreakerReset(); openIt();
        cons.lines.length = 0;
        await qwenMeetingEnd(ON, fetchStub);
        expect(lines().filter((l) => /qwen breaker: window .* \(meeting end\) answers=0 qwen-local=0 gemini=0$/.test(l)).length).toBe(1);
        await qwenMeetingEnd(ON, fetchStub);
        expect(lines().filter((l) => /\(meeting end\)/.test(l)).length).toBe(1);
    });   // mutation: qwenMeetingEnd does not print it
    it.each([['1', ON], ['unset = default ON', {}]])('a failed warm-up is one line and never throws (NATIVELY_QWEN_FALLBACK %s)', async (_n, env) => {
        mode = 'down';
        await expect(qwenMeetingStart(env, fetchStub)).resolves.toBeUndefined();
        expect(lines().some((l) => /qwen warm: failed .*ECONNREFUSED/.test(l))).toBe(true);
        await expect(qwenMeetingEnd(env, fetchStub)).resolves.toBeUndefined();
    });
    it('the warm-up has its own timeout, the constant from the spike (an uncached cold load took 228 s)', async () => {
        expect(QWEN_WARMUP_TIMEOUT_MS).toBe(240000);
        mode = 'hang';
        const p = qwenMeetingStart(ON, fetchStub);
        await vi.advanceTimersByTimeAsync(QWEN_WARMUP_TIMEOUT_MS - 1);
        expect(calls[0].signal!.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await p;
        expect(calls[0].signal!.aborted).toBe(true);
        expect(lines().some((l) => /qwen warm: failed/.test(l))).toBe(true);
    });   // mutation: the 120 s timeout of the first spec text
});

// er-1205 Task 2: the meeting state the early read checks at fire time (SPEC 2.7): open, warming, warm ok.
describe('er-1205: meeting state (qwenMeetingOpen, qwenWarming, qwenWarmOk)', () => {
    const fetch500 = (async () => new Response('nope', { status: 500 })) as unknown as typeof fetch;
    beforeEach(async () => { await qwenMeetingEnd(ON, fetchStub); cons.lines.length = 0; calls.length = 0; });

    it('(d) qwenMeetingOpen: false before any start (fresh module), true after start, false after end', async () => {
        vi.resetModules();
        const fresh = await import('./qwenFallback');
        expect(fresh.qwenMeetingOpen()).toBe(false);
        expect(qwenMeetingOpen()).toBe(false);
        await qwenMeetingStart(ON, fetchStub);
        expect(qwenMeetingOpen()).toBe(true);
        await qwenMeetingEnd(ON, fetchStub);
        expect(qwenMeetingOpen()).toBe(false);
    });   // mutation: the open flag is never reset at end
    it('(d) qwenMeetingOpen: false after qwenQuitRelease (quit goes through the meeting end)', async () => {
        vi.resetModules();
        const fresh = await import('./qwenFallback');
        await fresh.qwenMeetingStart(ON, fetchStub);
        expect(fresh.qwenMeetingOpen()).toBe(true);
        const held = fresh.qwenQuitRelease({ preventDefault: () => undefined }, () => undefined, ON, fetchStub);
        expect(held).toBe(true);
        expect(fresh.qwenMeetingOpen()).toBe(false);
        await vi.advanceTimersByTimeAsync(fresh.QWEN_QUIT_RELEASE_CAP_MS + 1);
    });
    it('(d) with the fallback off nothing is opened', async () => {
        await qwenMeetingStart(OFF, fetchStub);
        expect(qwenMeetingOpen()).toBe(false);
        expect(qwenWarming()).toBe(false);
        expect(qwenWarmOk()).toBe(false);
    });
    it('(e) qwenWarming: true while the warm-up /api/generate is pending; false after it resolves, after it fails, and after the end aborts it', async () => {
        expect(qwenWarming()).toBe(false);
        const ok = qwenMeetingStart(ON, fetchStub);
        expect(qwenWarming()).toBe(true);
        await ok;
        expect(qwenWarming()).toBe(false);

        mode = 'down';
        const bad = qwenMeetingStart(ON, fetchStub);
        expect(qwenWarming()).toBe(true);
        await bad;
        expect(qwenWarming()).toBe(false);

        mode = 'hang';
        const hung = qwenMeetingStart(ON, fetchStub);
        await vi.advanceTimersByTimeAsync(1000);
        expect(qwenWarming()).toBe(true);
        mode = 'ok';
        await qwenMeetingEnd(ON, fetchStub);
        await hung;
        expect(qwenWarming()).toBe(false);
    });   // mutation: warmCtl is never cleared
    it('(f) qwenWarmOk: false before a start and while the warm-up is pending; true after "qwen warm: ok"', async () => {
        expect(qwenWarmOk()).toBe(false);
        mode = 'hang';
        const p = qwenMeetingStart(ON, fetchStub);
        await vi.advanceTimersByTimeAsync(1000);
        expect(qwenWarmOk()).toBe(false);
        mode = 'ok';
        await qwenMeetingEnd(ON, fetchStub);
        await p;
        const q = qwenMeetingStart(ON, fetchStub);
        expect(qwenWarmOk()).toBe(false);   // sent, not yet answered
        await q;
        expect(lines().some((l) => /qwen warm: ok/.test(l))).toBe(true);
        expect(qwenWarmOk()).toBe(true);
    });   // mutation: set true when the warm-up is sent
    it('(f) qwenWarmOk stays false after a warm-up that answers 500, is refused, or is aborted by the end', async () => {
        await qwenMeetingStart(ON, fetch500);
        expect(qwenWarmOk()).toBe(false);
        expect(lines().some((l) => /qwen warm: failed HTTP 500/.test(l))).toBe(true);
        mode = 'down';
        await qwenMeetingStart(ON, fetchStub);
        expect(qwenWarmOk()).toBe(false);
        mode = 'hang';
        const p = qwenMeetingStart(ON, fetchStub);
        await vi.advanceTimersByTimeAsync(1000);
        mode = 'ok';
        await qwenMeetingEnd(ON, fetchStub);
        await p;
        expect(qwenWarmOk()).toBe(false);
    });
    it('(f) qwenWarmOk goes false at the end; a new meeting resets it to false first, then true on its own success', async () => {
        await qwenMeetingStart(ON, fetchStub);
        expect(qwenWarmOk()).toBe(true);
        await qwenMeetingEnd(ON, fetchStub);
        expect(qwenWarmOk()).toBe(false);
        await qwenMeetingStart(ON, fetchStub);
        expect(qwenWarmOk()).toBe(true);
        const again = qwenMeetingStart(ON, fetch500);
        expect(qwenWarmOk()).toBe(false);   // reset before the new warm-up is answered
        await again;
        expect(qwenWarmOk()).toBe(false);   // its own failure
    });   // mutation: not reset at start / at end
});
