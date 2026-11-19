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
 * WhatToAnswerLLM.answeringModel.test.ts, extended per the h40c review (fix round 1, M4):
 * 'silent': the request is accepted and the first chunk never arrives — and, like the real
 *   SDK's pending fetch/body read, its abort signal firing rejects it with an AbortError,
 *   instead of hanging forever unconditionally (the review: "the fake 'silent' ignores
 *   abortSignal", so no unit test ever exercised an aborted loser's own rejection).
 * { error: string }: a failure before any token, with per-step text — a bare 'error' string
 *   made cases 4-6 indistinguishable (the review, M4: "both legs fail with the same text, so
 *   throwing b.err first would also pass").
 * string[]: the chunks stream immediately.
 * { after, chunks }: the chunks stream once `after` ms have passed — the hedge's front can
 *   answer AFTER the trigger has already started the back, so "silent" alone can't model it.
 * { after, error }: a failure once `after` ms have passed (both legs failing on the trigger
 *   path, after both have been raced in — distinct from a pre-token error, which never reaches
 *   the trigger at all).
 * { gate, chunks }: the chunks stream once the shared `gate` promise resolves — lets a test put
 *   two legs' first tokens in the same tick (M1's repro), which no fixed delay can guarantee.
 */
type ErrorStep = { error: string };
type DelayedStep = { after: number; chunks: string[] } | { after: number; error: string };
type GatedStep = { gate: Promise<void>; chunks: string[] };
/** fix-1119 A: the chunks stream, then (after `afterMs`, default at once) the SDK throws — the 2026-11-17 EF01 shape. */
type MidStep = { chunks: string[]; thenError: string; afterMs?: number };
const plan: Array<'silent' | ErrorStep | string[] | DelayedStep | GatedStep | MidStep> = [];
/** The abort signal each SDK call was given, in call order. */
const signals: Array<AbortSignal | null> = [];
const abortError = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
const generateContentStream = vi.fn(async (params: { model: string; contents: unknown; config?: Record<string, unknown> }) => {
    const step = plan[generateContentStream.mock.calls.length - 1] ?? ['unplanned call'];
    const signal = (params.config?.abortSignal as AbortSignal | undefined) ?? null;
    signals.push(signal);
    if (typeof step === 'object' && !Array.isArray(step) && 'error' in step && !('after' in step)) {
        throw new Error(step.error);
    }
    const streamed = step;   // typed without the pre-token ErrorStep, which the closure below would otherwise forget
    async function* stream() {
        if (typeof streamed === 'object' && !Array.isArray(streamed) && 'thenError' in streamed) {
            for (const text of streamed.chunks) yield { text: () => text };
            if (streamed.afterMs) await new Promise<void>((resolve) => setTimeout(resolve, streamed.afterMs));
            throw new Error(streamed.thenError);   // fix-1119 A: words, then the SDK throws
        }
        if (streamed === 'silent') {
            await new Promise<never>((_resolve, reject) => {
                if (!signal) return;   // no signal: the wait never completes
                if (signal.aborted) { reject(abortError()); return; }
                signal.addEventListener('abort', () => reject(abortError()), { once: true });
            });
            return;
        }
        if (typeof streamed === 'object' && !Array.isArray(streamed) && 'gate' in streamed) {
            await streamed.gate;
            for (const text of streamed.chunks) yield { text: () => text };
            return;
        }
        if (typeof streamed === 'object' && !Array.isArray(streamed) && 'after' in streamed) {
            const delayed = streamed as DelayedStep;
            await new Promise<void>((resolve) => setTimeout(resolve, delayed.after));
            if ('error' in delayed) throw new Error(delayed.error);
            for (const text of delayed.chunks) yield { text: () => text };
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
import { ANSWER_RESTART } from './llm/streamTaps';

async function drain(gen: AsyncGenerator<string, void, unknown>) {
    const chunks: string[] = [];
    for await (const chunk of gen) chunks.push(chunk);
    return chunks;
}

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
/** The engine's technical call: the same as `technical`, carrying the generation's answer signal (only such callers get a re-ask). */
const technicalA = (h: LLMHelper, s: AbortSignal = new AbortController().signal) =>
    h.streamChat('how do you make ingestion idempotent', undefined, undefined, VERBAL_WHAT_TO_ANSWER_PROMPT, false, 'gemini-3.1-flash-lite', undefined, s);

/** The technical route's exact call (WhatToAnswerLLM → streamChat with the verbal prompt). */
const technical = (helper: LLMHelper) =>
    helper.streamChat('how do you make ingestion idempotent', undefined, undefined, VERBAL_WHAT_TO_ANSWER_PROMPT, false, 'gemini-3.1-flash-lite');

/** The models the SDK was actually asked, in order. */
const asked = () => generateContentStream.mock.calls.map((c) => c[0].model);

/**
 * The verbal hedge, the shipped default since flight h40c (2026-09-29): gemini-3.5-flash-lite
 * starts first; with no first token by the trigger (default 2500 ms), or a pre-token failure,
 * gemini-3.1-flash-lite starts beside it and the first token wins — the other request is aborted
 * through its own signal (never AbortSignal.any: it leaks under Electron 33). Most cases below set
 * NATIVELY_VERBAL_HEDGE=1 in beforeEach; the default-on pin unsets it, and the opt-out pin sets
 * '0', which restores the previous stall race — see verbalHedge.ts and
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

    it('both legs carry their own level whatever the environment says: front HIGH, back LOW, under NATIVELY_GEMINI_THINKING_LEVEL=MINIMAL', async () => {
        process.env.NATIVELY_GEMINI_THINKING_LEVEL = 'MINIMAL';
        plan.push('silent', ['The back answered.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(5000);
            await out;
            const calls = generateContentStream.mock.calls.map((c) => c[0]);
            expect(calls.map((c) => c.model)).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            expect(calls[0].config?.thinkingConfig).toEqual({ thinkingLevel: 'HIGH' });
            expect(calls[1].config?.thinkingConfig).toEqual({ thinkingLevel: 'LOW' });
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
            await vi.advanceTimersByTimeAsync(2499);
            expect(generateContentStream).toHaveBeenCalledTimes(1);
            await vi.advanceTimersByTimeAsync(1);
            expect(generateContentStream).toHaveBeenCalledTimes(2);
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            const chunks = await out;
            expect(chunks[0]).toBe('__model_source:gemini-3.1-flash-lite (hedge)__');
            expect(chunks.join('')).toContain('The back answered.');
            expect(signals[0]?.aborted).toBe(true);
            const lines = log.mock.calls.map((c) => c.join(' '));
            expect(lines.find((l) => l.includes('back started'))).toMatch(/back started at 2500ms reason=trigger/);
            expect(lines.find((l) => l.includes('won by'))).toMatch(/won by gemini-3\.1-flash-lite at \d+ms; other=aborted/);
        } finally {
            log.mockRestore();
        }
    });

    it('H2 (bundle-2): a silent front and a back whose first token comes 1000 ms after it starts: the back wins at ~3500 ms, back started at ~2500 ms', async () => {
        plan.push('silent', { after: 1000, chunks: ['The back answered.'] });
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(2499);
            expect(generateContentStream).toHaveBeenCalledTimes(1);
            await vi.advanceTimersByTimeAsync(1);
            expect(generateContentStream).toHaveBeenCalledTimes(2);
            await vi.advanceTimersByTimeAsync(1000);
            const chunks = await out;
            expect(chunks[0]).toBe('__model_source:gemini-3.1-flash-lite (hedge)__');
            const lines = log.mock.calls.map((c) => c.join(' '));
            expect(lines.find((l) => l.includes('back started'))).toMatch(/back started at 2500ms reason=trigger/);
            expect(lines.find((l) => l.includes('won by'))).toMatch(/won by gemini-3\.1-flash-lite at 3500ms/);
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
        plan.push({ error: '503 front' }, ['Back answered after the front failed.']);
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
        plan.push({ after: 7000, chunks: ['Front answered late.'] }, { error: '503 back' });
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

    it('h40c review M1: front yields nothing (empty stream), back yields tokens — the back is started with reason=front-empty and wins; the loser is labelled empty, not aborted', async () => {
        plan.push([], ['Back answered.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(1);
            expect(generateContentStream).toHaveBeenCalledTimes(2);
            const chunks = await out;
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            expect(chunks[0]).toBe('__model_source:gemini-3.1-flash-lite (hedge)__');
            expect(chunks.join('')).toContain('Back answered.');
            // The front already settled empty on its own — nothing to abort.
            expect(signals[0]?.aborted).toBe(false);
            const lines = log.mock.calls.map((c) => c.join(' '));
            expect(lines.find((l) => l.includes('back started'))).toMatch(/back started at \d+ms reason=front-empty/);
            expect(lines.find((l) => l.includes('won by'))).toMatch(/won by gemini-3\.1-flash-lite at \d+ms; other=empty/);
        } finally {
            log.mockRestore();
        }
    });

    it('h40c review M1: both legs yield nothing — the generator ends without throwing, and the warn line names both empty', async () => {
        plan.push([], []);
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(1);
            const chunks = await out;
            expect(chunks).toEqual([]);
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            const line = warn.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('no answer'));
            expect(line).toMatch(/no answer - front empty, back empty/);
        } finally {
            warn.mockRestore();
        }
    });

    it('both legs fail before a first token: the fronts error propagates, as the opt-out stall race (NATIVELY_VERBAL_HEDGE=0) does', async () => {
        // Distinct text per leg (h40c review M4): a bare 'error' step on both legs made this
        // pass even if the code threw the BACK's error first — the assertion below pins which
        // one it must be.
        plan.push({ error: '503 front' }, { error: '503 back' });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            // Attach the rejection handler in the same tick `out` is created — both legs fail fast
            // enough (no timer needed) that an `await` in between would leave `out` briefly
            // unhandled and print a transient (if harmless) unhandled-rejection warning.
            const rejected = expect(out).rejects.toThrow(/503 front/);
            await vi.advanceTimersByTimeAsync(1);
            await rejected;
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            const line = warn.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('no answer'));
            expect(line).toMatch(/no answer - front error, back error/);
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
        expect(asked()).toEqual(['gemini-3.5-flash-lite']);
        expect(signals[0]?.aborted).toBe(true);
    });

    it('trigger path, closing on the winners sentinel: both legs end up aborted (the loser by the winner-selection abort, the winner by the close)', async () => {
        plan.push('silent', ['Back answered.']);
        const helper = new LLMHelper('fake-gemini-key');
        const gen = technical(helper);
        const firstChunk = gen.next();   // starts the generator; registers the trigger timer
        await vi.advanceTimersByTimeAsync(5000);   // trigger fires; the back starts and answers at once
        const { value, done } = await firstChunk;
        expect(done).toBe(false);
        expect(value).toBe('__model_source:gemini-3.1-flash-lite (hedge)__');
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        await gen.return(undefined);
        await vi.advanceTimersByTimeAsync(0);
        expect(signals[0]?.aborted).toBe(true);   // front — the loser, aborted when the back won
        expect(signals[1]?.aborted).toBe(true);   // back — the winner, aborted by the close on its sentinel
    });

    it('both legs fail on the trigger path (the front never answers by the trigger, then both fail): the fronts error propagates', async () => {
        // Distinct from "both legs fail before a first token" above: there, the front's OWN
        // pre-token failure decides the race before the trigger ever fires and only the back is
        // raced in; here BOTH legs are raced in at the trigger (front hasn't answered OR failed
        // yet) and both later fail — the `alive` countdown starts at 2, not 1.
        plan.push({ after: 6000, error: '503 front late' }, { after: 2000, error: '503 back late' });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            const rejected = expect(out).rejects.toThrow(/503 front late/);
            await vi.advanceTimersByTimeAsync(7000);
            await rejected;
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            const line = warn.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('no answer'));
            expect(line).toMatch(/no answer - front error, back error/);
        } finally {
            warn.mockRestore();
        }
    });

    it('M1 (h40c review): both legs first tokens land in the same tick after the trigger — the loser is still aborted, and labelled aborted, not empty', async () => {
        // Repro G (task-4-review.md, SD\rev4\hedge-repro.mjs): before the fix, `other` fell
        // through to 'empty' and the loser's `stop.abort()` was skipped whenever its `.settled`
        // was already `{kind:'token'}` by the time the winner was picked — a spoken answer
        // nobody reads, mislabelled as if nothing had been said. A shared gate promise, resolved
        // once both legs are parked awaiting it, reliably lands both `leg.first` resolutions in
        // the same microtask turn.
        let resolveGate!: () => void;
        const gate = new Promise<void>((r) => { resolveGate = r; });
        plan.push({ gate, chunks: ['Front answered.'] }, { gate, chunks: ['Back answered.'] });
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(5000);   // trigger: the back starts, both now await the same gate
            resolveGate();
            await vi.advanceTimersByTimeAsync(0);
            const chunks = await out;
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            const winnerIsFront = chunks[0] === '__model_source:gemini-3.5-flash-lite (hedge)__';
            const loserIdx = winnerIsFront ? 1 : 0;
            // The critical assertion: the loser — whichever it is — is aborted, never left
            // running unaborted just because it also happened to produce a token.
            expect(signals[loserIdx]?.aborted).toBe(true);
            const line = log.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('won by'));
            expect(line).toMatch(/other=aborted/);
        } finally {
            log.mockRestore();
        }
    });

    it('default-on pin: with the variable UNSET the technical route takes the hedge — front 3.5-lite first, the hedge sentinel, the back never starts', async () => {
        delete process.env[VERBAL_HEDGE_ENV];
        plan.push(['I would key every message ', 'by document id.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const helper = new LLMHelper('fake-gemini-key');
            const out = drain(technical(helper));
            await vi.advanceTimersByTimeAsync(10_000);
            const chunks = await out;
            expect(generateContentStream).toHaveBeenCalledTimes(1);
            expect(asked()).toEqual(['gemini-3.5-flash-lite']);
            expect(chunks[0]).toBe('__model_source:gemini-3.5-flash-lite (hedge)__');
            const line = log.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('won by'));
            expect(line).toMatch(/won by gemini-3\.5-flash-lite at \d+ms; other=not-started/);
        } finally {
            log.mockRestore();
        }
    });

    it("opt-out pin: '0' behaves exactly like the previous stall race (3.1-lite first, 3.5-lite raced in at 10 s), and logs no hedge line", async () => {
        process.env[VERBAL_HEDGE_ENV] = '0';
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

    it('invalid-value pin: an invalid flag value throws, naming the variable, instead of flying silently on or off', async () => {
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

    it('m7 (review) the stall race removes its abort listener from the generation signal once the answer is drained', async () => {
        process.env[VERBAL_HEDGE_ENV] = '0';
        plan.push(['Answered directly.']);
        const ctl = new AbortController();
        const add = vi.spyOn(ctl.signal, 'addEventListener');
        const remove = vi.spyOn(ctl.signal, 'removeEventListener');
        const helper = new LLMHelper('fake-gemini-key');
        const chunks = await drain(helper.streamVerbalWithGeminiFlash('tell me about a conflict', VERBAL_WHAT_TO_ANSWER_PROMPT, undefined, 'gemini-3.5-flash', false, ctl.signal));
        expect(chunks.join('')).toContain('Answered directly.');
        const abortAdds = add.mock.calls.filter((c) => c[0] === 'abort');
        expect(abortAdds.length).toBeGreaterThan(0);
        for (const a of abortAdds) expect(remove.mock.calls.some((c) => c[0] === 'abort' && c[1] === a[1])).toBe(true);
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
});

describe('fix-1119 A: a winner that dies after its first token is re-asked once on the other Flash Lite', () => {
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

    it('A1: front 3.5-lite dies mid-answer: 3.1-lite (LOW) is asked with the same strings; restart sentinel, label, then the new answer', async () => {
        plan.push(MID(), ['A container is a running instance of an image.']);
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const out = drain(technicalA(new LLMHelper('fake-gemini-key')));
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
            const out = drain(technicalA(new LLMHelper('fake-gemini-key')));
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
            const out = drainUntilError(technicalA(new LLMHelper('fake-gemini-key')));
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
            const out = drainUntilError(technicalA(new LLMHelper('fake-gemini-key'))).finally(() => { settled = true; });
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
            const out = drainUntilError(technicalA(new LLMHelper('fake-gemini-key')));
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
            for await (const c of technicalA(new LLMHelper('fake-gemini-key'))) { if (c === ANSWER_RESTART) break; }
            await vi.advanceTimersByTimeAsync(0);
            expect(asked()).toHaveLength(2);
            expect(signals[1]?.aborted).toBe(true);
        } finally { log.mockRestore(); }
    });

    it('A8 (scope pin): with NATIVELY_VERBAL_HEDGE=0 a mid-answer death still propagates with one request (the stall race is unchanged)', async () => {
        process.env[VERBAL_HEDGE_ENV] = '0';
        plan.push(MID());
        const { err } = await drainUntilError(technicalA(new LLMHelper('fake-gemini-key')));
        expect(err?.message).toBe('Incomplete JSON segment at the end');
        expect(asked()).toHaveLength(1);
    });

    // review C1: the typed-chat IPC path streams this hedge with NO answer signal and cannot honour the sentinel: it keeps today's propagation.
    it('A9 (scope pin, typed path): no answer signal: a mid-answer death propagates, one request, no sentinel', async () => {
        plan.push(MID());
        const { chunks, err } = await drainUntilError(new LLMHelper('fake-gemini-key').streamVerbalWithGeminiFlash('what is a docker image', VERBAL_WHAT_TO_ANSWER_PROMPT, undefined, 'gemini-3.1-flash-lite'));
        expect(err?.message).toBe('Incomplete JSON segment at the end');
        expect(asked()).toHaveLength(1);
        expect(chunks).not.toContain(ANSWER_RESTART);
    });

    // review I2: the queue releases (and the next answer aborts this one) `stall` ms after the last visible token; a stream that died
    // late leaves too little of that budget for a re-ask to show its first words.
    it('A10: the stream died 7500 ms after its last chunk: too little budget, no re-ask, original error, one skipped warn', async () => {
        plan.push({ chunks: ['A Docker image is '], thenError: 'late death', afterMs: 7500 });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const log = vi.spyOn(console, 'log').mockImplementation(() => {});
        try {
            const out = drainUntilError(technicalA(new LLMHelper('fake-gemini-key')));
            await vi.advanceTimersByTimeAsync(7500);
            const { chunks, err } = await out;
            expect(err?.message).toBe('late death');
            expect(chunks).not.toContain(ANSWER_RESTART);
            expect(asked()).toHaveLength(1);
            expect(lines(warn).filter((l) => l.includes('verbal re-ask: skipped'))).toHaveLength(1);
        } finally { warn.mockRestore(); log.mockRestore(); }
    });
});
