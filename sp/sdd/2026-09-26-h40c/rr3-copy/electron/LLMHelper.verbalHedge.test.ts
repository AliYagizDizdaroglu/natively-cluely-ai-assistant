import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Same import-time shims as LLMHelper.stallFallback.test.ts (electron surface + Gemini SDK).
vi.mock('electron', () => ({
    app: {
        getPath: vi.fn(() => 'C:/tmp'),
        getName: vi.fn(() => 'test'),
        on: vi.fn(),
    },
    safeStorage: {
        isEncryptionAvailable: () => false,
        encryptString: (s: string) => Buffer.from(s),
        decryptString: (b: Buffer) => b.toString(),
    },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

/**
 * The SDK stream per call, in call order — the vocabulary of
 * WhatToAnswerLLM.answeringModel.test.ts, extended with `{ after, chunks }` for a leg whose
 * first token is due only after `after` ms (the hedge's front can answer AFTER the trigger has
 * already started the back, so "silent" — never — is not enough to model it).
 * 'silent': the request is accepted and the first chunk never arrives.
 * 'error': a 503 before any token — the request itself rejects, as the SDK's does.
 * string[]: the chunks stream immediately.
 * { after, chunks }: the chunks stream once `after` ms have passed.
 */
const plan: Array<'silent' | 'error' | string[] | { after: number; chunks: string[] }> = [];
/** The abort signal each SDK call was given, in call order. */
const signals: Array<AbortSignal | null> = [];
const generateContentStream = vi.fn(async (params: { model: string; contents: unknown; config?: Record<string, unknown> }) => {
    const step = plan[generateContentStream.mock.calls.length - 1] ?? ['unplanned call'];
    const signal = (params.config?.abortSignal as AbortSignal | undefined) ?? null;
    signals.push(signal);
    if (step === 'error') throw new Error('got status: 503 Service Unavailable');
    const streamed = step;   // typed without 'error', which the closure below would otherwise forget
    async function* stream() {
        if (streamed === 'silent') { await new Promise<never>(() => {}); return; }
        if (typeof streamed === 'object' && !Array.isArray(streamed) && 'after' in streamed) {
            await new Promise<void>((resolve) => setTimeout(resolve, streamed.after));
            for (const text of streamed.chunks) yield { text: () => text };
            return;
        }
        for (const text of streamed as string[]) yield { text: () => text };
    }
    return stream();
});

vi.mock('@google/genai', () => ({
    GoogleGenAI: vi.fn().mockImplementation(() => ({
        models: { generateContentStream },
    })),
}));

import { LLMHelper } from './LLMHelper';
import { VERBAL_WHAT_TO_ANSWER_PROMPT } from './llm/prompts';
import { VERBAL_HEDGE_ENV, VERBAL_HEDGE_TRIGGER_ENV } from './llm/verbalHedge';

async function drain(gen: AsyncGenerator<string, void, unknown>) {
    const chunks: string[] = [];
    for await (const chunk of gen) chunks.push(chunk);
    return chunks;
}

/** The technical route's exact call (WhatToAnswerLLM → streamChat with the verbal prompt). */
const technical = (helper: LLMHelper) =>
    helper.streamChat('how do you make ingestion idempotent', undefined, undefined, VERBAL_WHAT_TO_ANSWER_PROMPT, false, 'gemini-3.1-flash-lite');

/** The models the SDK was actually asked, in order. */
const asked = () => generateContentStream.mock.calls.map((c) => c[0].model);

/**
 * The verbal hedge (NATIVELY_VERBAL_HEDGE=1): gemini-3.5-flash-lite starts first; with no first
 * token by the trigger (default 5000 ms), or a pre-token failure, gemini-3.1-flash-lite starts
 * beside it and the first token wins — the other request is aborted through its own signal
 * (never AbortSignal.any: it leaks under Electron 33). Off unless the flag is set, so a flight
 * can compare the shipped stall race against the hedge — see verbalHedge.ts and
 * docs/superpowers/specs/2026-09-24-verbal-hedge-proposal.md.
 */
describe('the verbal hedge races gemini-3.5-flash-lite against gemini-3.1-flash-lite', () => {
    const savedHedge = process.env[VERBAL_HEDGE_ENV];
    const savedTrigger = process.env[VERBAL_HEDGE_TRIGGER_ENV];
    const savedLevel = process.env.NATIVELY_GEMINI_THINKING_LEVEL;

    beforeEach(() => {
        vi.useFakeTimers();
        generateContentStream.mockClear();
        plan.length = 0;
        signals.length = 0;
        process.env[VERBAL_HEDGE_ENV] = '1';
        delete process.env[VERBAL_HEDGE_TRIGGER_ENV];
        delete process.env.NATIVELY_GEMINI_THINKING_LEVEL;
    });
    afterEach(() => {
        vi.useRealTimers();
        if (savedHedge === undefined) delete process.env[VERBAL_HEDGE_ENV]; else process.env[VERBAL_HEDGE_ENV] = savedHedge;
        if (savedTrigger === undefined) delete process.env[VERBAL_HEDGE_TRIGGER_ENV]; else process.env[VERBAL_HEDGE_TRIGGER_ENV] = savedTrigger;
        if (savedLevel === undefined) delete process.env.NATIVELY_GEMINI_THINKING_LEVEL; else process.env.NATIVELY_GEMINI_THINKING_LEVEL = savedLevel;
    });

    it('front speaks at once: one call, the hedge sentinel, and the back never starts', async () => {
        plan.push(['I would key every message ', 'by document id.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(10_000);
            const chunks = await out;
            expect(generateContentStream).toHaveBeenCalledTimes(1);
            expect(asked()).toEqual(['gemini-3.5-flash-lite']);
            expect(chunks).toEqual([
                '__model_source:gemini-3.5-flash-lite (hedge)__',
                'I would key every message ',
                'by document id.',
            ]);
            const line = log.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('won by'));
            expect(line).toMatch(/won by gemini-3\.5-flash-lite at \d+ms; other=not-started/);
        } finally {
            log.mockRestore();
        }
    });

    it('front silent past the trigger: the back starts beside it and wins', async () => {
        plan.push('silent', ['The back answered.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(4999);
            expect(generateContentStream).toHaveBeenCalledTimes(1);
            await vi.advanceTimersByTimeAsync(1);
            expect(generateContentStream).toHaveBeenCalledTimes(2);
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            const chunks = await out;
            expect(chunks[0]).toBe('__model_source:gemini-3.1-flash-lite (hedge)__');
            expect(chunks.join('')).toContain('The back answered.');
            expect(signals[0]?.aborted).toBe(true);
            const lines = log.mock.calls.map((c) => c.join(' '));
            expect(lines.find((l) => l.includes('back started'))).toMatch(/back started at 5000ms reason=trigger/);
            expect(lines.find((l) => l.includes('won by'))).toMatch(/won by gemini-3\.1-flash-lite at \d+ms; other=aborted/);
        } finally {
            log.mockRestore();
        }
    });

    it('front answers slowly, past the trigger, but before the back: front wins, back is aborted', async () => {
        plan.push({ after: 6000, chunks: ['Front answered late.'] }, 'silent');
        const helper = new LLMHelper('fake-gemini-key');
        const out = drain(technical(helper));
        await vi.advanceTimersByTimeAsync(6000);
        const chunks = await out;
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        expect(chunks[0]).toBe('__model_source:gemini-3.5-flash-lite (hedge)__');
        expect(chunks.join('')).toContain('Front answered late.');
        expect(signals[1]?.aborted).toBe(true);
    });

    it('front fails before its first token: the back starts at once and wins', async () => {
        plan.push('error', ['Back answered after the front failed.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(1);
            expect(generateContentStream).toHaveBeenCalledTimes(2);
            const chunks = await out;
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            expect(chunks[0]).toBe('__model_source:gemini-3.1-flash-lite (hedge)__');
            // The front already failed on its own — nothing aborts a leg that is already settled.
            expect(signals[0]?.aborted).toBe(false);
            const lines = log.mock.calls.map((c) => c.join(' '));
            expect(lines.find((l) => l.includes('back started'))).toMatch(/back started at \d+ms reason=front-error/);
            expect(lines.find((l) => l.includes('won by'))).toMatch(/won by gemini-3\.1-flash-lite at \d+ms; other=failed/);
        } finally {
            log.mockRestore();
            warn.mockRestore();
        }
    });

    it('front is slow, back fails before its first token: front still wins once it answers', async () => {
        plan.push({ after: 7000, chunks: ['Front answered late.'] }, 'error');
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(7000);
            const chunks = await out;
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            expect(chunks[0]).toBe('__model_source:gemini-3.5-flash-lite (hedge)__');
            expect(signals[0]?.aborted).toBe(false);
            const line = log.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('won by'));
            expect(line).toMatch(/won by gemini-3\.5-flash-lite at \d+ms; other=failed/);
        } finally {
            log.mockRestore();
        }
    });

    it('both legs fail before a first token: the fronts error propagates, as the shipped race does', async () => {
        plan.push('error', 'error');
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            // Attach the rejection handler in the same tick `out` is created — both legs fail fast
            // enough (no timer needed) that an `await` in between would leave `out` briefly
            // unhandled and print a transient (if harmless) unhandled-rejection warning.
            const rejected = expect(out).rejects.toThrow(/503/);
            await vi.advanceTimersByTimeAsync(1);
            await rejected;
        } finally {
            warn.mockRestore();
        }
    });

    it('the front carries the level 3.5-lite honours (LOW mapped to HIGH); the back keeps LOW; same system bytes', async () => {
        plan.push('silent', ['Back answered.']);
        const helper = new LLMHelper('fake-gemini-key');
        const out = drain(technical(helper));
        await vi.advanceTimersByTimeAsync(5000);
        await out;
        const [front, back] = generateContentStream.mock.calls.map((c) => c[0]);
        expect((front.config as any)?.thinkingConfig).toEqual({ thinkingLevel: 'HIGH' });
        expect((back.config as any)?.thinkingConfig).toEqual({ thinkingLevel: 'LOW' });
        expect((back.config as any)?.systemInstruction).toBe((front.config as any)?.systemInstruction);
    });

    it('NATIVELY_VERBAL_HEDGE_TRIGGER_MS overrides the trigger', async () => {
        process.env[VERBAL_HEDGE_TRIGGER_ENV] = '300';
        plan.push('silent', ['Back answered.']);
        const helper = new LLMHelper('fake-gemini-key');
        const out = drain(technical(helper));
        await vi.advanceTimersByTimeAsync(299);
        expect(generateContentStream).toHaveBeenCalledTimes(1);
        await vi.advanceTimersByTimeAsync(1);
        expect(generateContentStream).toHaveBeenCalledTimes(2);
        await out;
    });

    it('closing on the winners sentinel aborts the winners request', async () => {
        plan.push(['Front answered.']);
        const helper = new LLMHelper('fake-gemini-key');
        for await (const c of technical(helper)) { void c; break; }
        // The abortOnClose pattern (LLMHelper.abortOnClose.test.ts): nothing orders the
        // un-awaited close's teardown before the loop's end, so read the signal a macrotask later.
        await vi.advanceTimersByTimeAsync(0);
        expect(signals[0]?.aborted).toBe(true);
    });

    it('default-off pin: the flag unset behaves exactly like today, and logs no hedge line', async () => {
        delete process.env[VERBAL_HEDGE_ENV];
        plan.push('silent', ['fallback answer']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(9_999);
            expect(generateContentStream).toHaveBeenCalledTimes(1);
            await vi.advanceTimersByTimeAsync(1);
            expect(generateContentStream).toHaveBeenCalledTimes(2);
            const chunks = await out;
            expect(asked()).toEqual(['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite']);
            expect(chunks[0]).toBe('__model_source:gemini-3.5-flash-lite (fallback)__');
            expect(log.mock.calls.some((c) => c.join(' ').includes('verbal hedge'))).toBe(false);
        } finally {
            log.mockRestore();
        }
    });

    it('default-off pin: an invalid flag value throws, naming the variable, instead of flying silently off', async () => {
        process.env[VERBAL_HEDGE_ENV] = 'yes';
        plan.push(['unused']);
        const helper = new LLMHelper('fake-gemini-key');
        await expect(drain(technical(helper))).rejects.toThrow(/NATIVELY_VERBAL_HEDGE/);
    });

    it('the behavioral route takes the same hedge (one implementation): front 3.5-lite first', async () => {
        plan.push(['Behavioral answer.']);
        const helper = new LLMHelper('fake-gemini-key');
        const chunks = await drain(helper.streamVerbalWithGeminiFlash('tell me about a conflict', VERBAL_WHAT_TO_ANSWER_PROMPT));
        expect(asked()).toEqual(['gemini-3.5-flash-lite']);
        expect(chunks[0]).toBe('__model_source:gemini-3.5-flash-lite (hedge)__');
    });

    it('a non-lite primary is not hedged: it keeps the ordinary stall race', async () => {
        plan.push(['Answered directly.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const chunks = await drain(helper.streamVerbalWithGeminiFlash('tell me about a conflict', VERBAL_WHAT_TO_ANSWER_PROMPT, undefined, 'gemini-3.5-flash'));
            expect(asked()[0]).toBe('gemini-3.5-flash');
            expect(chunks.join('')).not.toContain('(hedge)');
            expect(log.mock.calls.some((c) => c.join(' ').includes('verbal hedge'))).toBe(false);
        } finally {
            log.mockRestore();
        }
    });
});
