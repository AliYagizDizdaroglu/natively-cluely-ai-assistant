import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

/**
 * The Gemini SDK per call, in call order (the vocabulary of LLMHelper.verbalHedge.test.ts plus a timeline step):
 * 'silent': accepted, never a chunk, and its abort signal rejects it like the real SDK's pending read.
 * { after, error }: a 503 once `after` ms have passed (abort-aware).
 * { timeline }: chunks at absolute offsets from the request's start, e.g. [[5000, 'a'], [35000, 'b']].
 */
type Step = 'silent' | { after: number; error: string } | { timeline: Array<[number, string]> };
const plan: Step[] = [];
const signals: Array<AbortSignal | null> = [];
const abortError = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
const sdkCalls: Array<{ model: string }> = [];
const generateContentStream = async (params: { model: string; config?: Record<string, unknown> }) => {
    sdkCalls.push({ model: params.model });
    const step = plan[sdkCalls.length - 1] ?? 'silent';
    const signal = (params.config?.abortSignal as AbortSignal | undefined) ?? null;
    signals.push(signal);
    const waitOrAbort = (ms: number) => new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, ms);
        signal?.addEventListener('abort', () => { clearTimeout(t); reject(abortError()); }, { once: true });
    });
    async function* stream() {
        if (step === 'silent') {
            await new Promise<never>((_r, reject) => {
                if (!signal) return;
                if (signal.aborted) { reject(abortError()); return; }
                signal.addEventListener('abort', () => reject(abortError()), { once: true });
            });
            return;
        }
        if ('error' in step) { await waitOrAbort(step.after); throw new Error(step.error); }
        let at = 0;
        for (const [when, text] of step.timeline) { await waitOrAbort(when - at); at = when; yield { text: () => text }; }
    }
    return stream();
};
vi.mock('@google/genai', () => ({
    GoogleGenAI: function () { return { models: { generateContentStream } }; },
}));

import { IntelligenceEngine } from './IntelligenceEngine';
import { SessionTracker } from './SessionTracker';
import { LLMHelper } from './LLMHelper';
import { WhatToAnswerLLM } from './llm/WhatToAnswerLLM';
import { createAnswerQueue } from './services/answerQueue';

const QUESTION = 'How would you debug a slow query in production?';
const BASE = { intentOverride: 'verbal' as const, bypassCooldown: true };
const ENV = ['NATIVELY_ANSWER_CAP_MS', 'NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_GEMINI_THINKING_LEVEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));

function record(engine: IntelligenceEngine) {
    const ev: { tok: any[][]; fin: any[][]; end: any[][] } = { tok: [], fin: [], end: [] };
    engine.on('suggested_answer_token', (...a: any[]) => { ev.tok.push(a); });
    engine.on('suggested_answer', (...a: any[]) => { ev.fin.push(a); });
    engine.on('suggested_answer_end', (...a: any[]) => { ev.end.push(a); });
    engine.on('error', () => { /* EventEmitter would throw without a listener */ });
    return ev;
}
const asked = () => sdkCalls.map((c) => c.model);

describe('R16b per-generation AbortController', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it('AB1 generation 1 is waiting for its first token when generation 2 starts: generation 1\'s signal fires at once, not at its next token', async () => {
        const seen: AbortSignal[] = [];
        let call = 0;
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* (...args: any[]) {
            const signal = args[9] as AbortSignal;   // the 10th argument
            seen.push(signal);
            if (++call === 1) { await new Promise<void>((r) => signal.addEventListener('abort', () => r(), { once: true })); return; }
            yield 'Second answer text here.';
        });
        const engine = new IntelligenceEngine({} as any, new SessionTracker());
        record(engine);
        const first = engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 1 });
        await vi.waitFor(() => expect(seen).toHaveLength(1));
        expect(seen[0].aborted).toBe(false);
        const second = engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 2 });
        await vi.waitFor(() => expect(seen).toHaveLength(2));
        expect(seen[0].aborted).toBe(true);        // fired when generation 2 started; generation 1 never yielded a token
        expect(seen[1].aborted).toBe(false);
        await Promise.all([first, second]);
    });

    it('a generation that ends without a token because it was superseded ends aborted, with no final answer and no error', async () => {
        let call = 0;
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* (...args: any[]) {
            const signal = args[9] as AbortSignal;
            if (++call === 1) { await new Promise<void>((r) => signal.addEventListener('abort', () => r(), { once: true })); return; }
            yield 'Second answer text here.';
        });
        const engine = new IntelligenceEngine({} as any, new SessionTracker());
        const ev = record(engine);
        const errors: unknown[] = [];
        engine.on('error', (e: unknown) => errors.push(e));
        const first = engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 1 });
        await vi.waitFor(() => expect(call).toBe(1));
        await engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 2 });
        await first;
        expect(ev.end.map((e) => [e[0], e[1]]).sort()).toEqual([[1, 'aborted'], [2, 'completed']]);
        expect(ev.fin).toHaveLength(1);
        expect(ev.fin[0][4]).toBe(2);
        expect(errors).toEqual([]);
    });

    it('AB2 reset() still breaks every stream: the next token is dropped and the generation ends aborted', async () => {
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* () { yield 'Old '; await gate; yield 'stale tail'; });
        const engine = new IntelligenceEngine({} as any, new SessionTracker());
        const ev = record(engine);
        const run = engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 1 });
        await vi.waitFor(() => expect(ev.tok).toHaveLength(1));
        engine.reset();
        release();
        await run;
        expect(ev.tok).toHaveLength(1);
        expect(ev.fin).toHaveLength(0);
        expect(ev.end.map((e) => [e[0], e[1]])).toEqual([[1, 'aborted']]);
    });
});

describe('I1 the queue\'s no-first-token bound over a path the engine\'s cap does not cover (a coding / Gemma / Ollama stand-in that never yields)', () => {
    afterEach(() => { vi.restoreAllMocks(); });

    it('NF1 abortCurrentAnswer() fires the stalled generation\'s signal and it ends aborted (no final, no error)', async () => {
        const seen: AbortSignal[] = [];
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* (...args: any[]) {
            const signal = args[9] as AbortSignal;
            seen.push(signal);
            await new Promise<void>((r) => signal.addEventListener('abort', () => r(), { once: true }));
        });
        const engine = new IntelligenceEngine({} as any, new SessionTracker());
        const ev = record(engine);
        const run = engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 1 });
        await vi.waitFor(() => expect(seen).toHaveLength(1));
        engine.abortCurrentAnswer();
        await run;
        expect(seen[0].aborted).toBe(true);
        expect(ev.fin).toHaveLength(0);
        expect(ev.end.map((e) => [e[0], e[1]])).toEqual([[1, 'aborted']]);
    });

    it('NF2 with the queue wired to the engine, turn 1 never yields: at startStallMs it is aborted and turn 2 is answered', async () => {
        let call = 0;
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* (...args: any[]) {
            const signal = args[9] as AbortSignal;
            if (++call === 1) { await new Promise<void>((r) => signal.addEventListener('abort', () => r(), { once: true })); return; }
            yield 'Second answer text here.';
        });
        const engine = new IntelligenceEngine({} as any, new SessionTracker());
        const ev = record(engine);
        const timers: { at: number; fn: () => void; live: boolean }[] = [];
        let now = 0;
        const logs: string[] = [];
        const q = createAnswerQueue({
            now: () => now,
            setTimer: (fn, ms) => { const h = { at: now + ms, fn, live: true }; timers.push(h); return h; },
            clearTimer: (h) => { (h as { live: boolean }).live = false; },
            log: (l) => logs.push(l),
            stallMs: 10_000, startStallMs: 35_000,
            onNoFirstToken: () => engine.abortCurrentAnswer(),
        });
        engine.on('suggested_answer_token', (_t: string, _q: string, _c: number, _r: unknown, _cues: unknown, turnId?: number) => { if (turnId != null) q.token(turnId); });
        engine.on('suggested_answer_end', (turnId: number | null, kind: 'completed' | 'aborted' | 'failed') => { if (turnId != null) q.ended(turnId, kind); });
        const runs: Promise<unknown>[] = [];
        q.submit(1, () => { runs.push(engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 1 })); });
        q.submit(2, () => { runs.push(engine.runWhatShouldISay('And how would you fix it?', 1.0, undefined, { ...BASE, turnId: 2 })); });
        await vi.waitFor(() => expect(call).toBe(1));
        expect(runs).toHaveLength(1);                       // turn 2 waits behind the hung answer
        now = 35_000;
        for (const t of timers.filter((x) => x.live && x.at <= now)) { t.live = false; t.fn(); }
        await Promise.all(runs);
        expect(logs).toContain('[Main] answer queue: release reason=no-first-token turn=1 idleMs=35000');
        expect(ev.end.map((e) => [e[0], e[1]]).sort()).toEqual([[1, 'aborted'], [2, 'completed']]);
        expect(ev.fin).toHaveLength(1);
        expect(ev.fin[0][4]).toBe(2);
        expect(q.snapshot()).toMatchObject({ inFlight: null });
    });
});

describe('R16 first-token cap, over the real engine, WhatToAnswerLLM and LLMHelper hedge (fake SDK, fake clock)', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        sdkCalls.length = 0;
        plan.length = 0; signals.length = 0;
        for (const k of ENV) delete process.env[k];   // all defaults: hedge on at 2500 ms, cap 30000 ms
    });
    afterEach(() => {
        vi.useRealTimers(); vi.restoreAllMocks();
        for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
    });
    const mkEngine = () => new IntelligenceEngine(new LLMHelper('fake-gemini-key'), new SessionTracker());
    const NO_ANSWER = '[No answer — no answer in time (30 s) — ask again]';

    it('H3 both legs silent: at 30 s both stop signals fire, no (fallback) redirect, the only token is the failure text, the end is failed', async () => {
        plan.push('silent', 'silent');
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const engine = mkEngine(); const ev = record(engine);
        const run = engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 7 });
        await vi.advanceTimersByTimeAsync(29_999);
        expect(ev.end).toHaveLength(0);
        expect(signals[0]?.aborted).toBe(false);
        expect(signals[1]?.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await run;
        expect(signals[0]?.aborted).toBe(true);
        expect(signals[1]?.aborted).toBe(true);
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);   // no redirect round
        expect(warn.mock.calls.map((c) => c.join(' ')).some((l) => l.includes('redirecting to'))).toBe(false);
        expect(ev.tok.map((t) => t[0])).toEqual([NO_ANSWER]);
        expect(ev.end.map((e) => [e[0], e[1]])).toEqual([[7, 'failed']]);
    });

    it('H3 calibration: with NATIVELY_ANSWER_CAP_MS=0 the same timeline still waits at 60 s of fake time', async () => {
        process.env.NATIVELY_ANSWER_CAP_MS = '0';
        plan.push('silent', 'silent');
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const engine = mkEngine(); const ev = record(engine);
        const run = engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 7 });
        await vi.advanceTimersByTimeAsync(60_000);
        expect(ev.end).toHaveLength(0);
        expect(ev.tok).toHaveLength(0);
        expect(signals[0]?.aborted).toBe(false);
        // a newer generation (R16b) is what ends it
        vi.spyOn(WhatToAnswerLLM.prototype, 'generateStream').mockImplementation(async function* () { yield 'Newer answer text.'; });
        await engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 8 });
        await run;
        expect(signals[0]?.aborted).toBe(true);
    });

    it('H3b both legs fail with 503 at 29 s and the redirect follows: the cap still fires at 30 s from generation start', async () => {
        // front 3.5 fails at 29 s; the back starts at 2.5 s and fails at 29 s; the redirect round's front (3.1) is silent.
        plan.push({ after: 29_000, error: '503 front' }, { after: 26_500, error: '503 back' }, 'silent', 'silent');
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const engine = mkEngine(); const ev = record(engine);
        const run = engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 7 });
        await vi.advanceTimersByTimeAsync(29_500);
        expect(asked().length).toBeGreaterThanOrEqual(3);          // the redirect round began
        expect(ev.end).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(499);
        expect(ev.end).toHaveLength(0);
        await vi.advanceTimersByTimeAsync(1);
        await run;
        expect(ev.tok.map((t) => t[0])).toEqual([NO_ANSWER]);
        expect(ev.end.map((e) => [e[0], e[1]])).toEqual([[7, 'failed']]);
        expect(asked()).toHaveLength(3);                                                                        // front, back, and the redirect round's front: its back (trigger 2.5 s) never started
        expect(signals[2]?.aborted).toBe(true);                                                                 // and the cap stopped it
    });

    it('H3c (RB2) a first token at 5 s and a stream still yielding at 35 s is not cut: completed, no failure text, the full text intact', async () => {
        plan.push({ timeline: [[5_000, 'First part of the answer. '], [35_000, 'And the last part arrives late.']] }, 'silent');
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const engine = mkEngine(); const ev = record(engine);
        const run = engine.runWhatShouldISay(QUESTION, 1.0, undefined, { ...BASE, turnId: 7 });
        await vi.advanceTimersByTimeAsync(40_000);
        await run;
        expect(ev.end.map((e) => [e[0], e[1]])).toEqual([[7, 'completed']]);
        const text = ev.tok.map((t) => t[0]).join('');
        expect(text).toContain('First part of the answer.');
        expect(text).toContain('And the last part arrives late.');
        expect(text).not.toContain('No answer');
        expect(ev.fin[0][0]).toContain('And the last part arrives late.');
    });
});
