// Pins the hedge x cue-mode seam: the real WhatToAnswerLLM over the real LLMHelper, with the hedge on
// (MAIN's default) and only the Gemini SDK stubbed. A hedge-won answer loses its cue block from the
// spoken text, reports its cues to onCues exactly once, and names the hedge winner.
// The "[LLMHelper] ModesManager injection failed (non-fatal)" stderr line is by design: LLMHelper.streamChat.test.ts:20-26.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

type Step = 'silent' | 'error' | string[] | { thenFail: string[] };
const plan: Step[] = [];
const signals: Array<AbortSignal | null> = [];
const generateContentStream = vi.fn(async (params: { model: string; contents: unknown; config?: Record<string, unknown> }) => {
    const step = plan[generateContentStream.mock.calls.length - 1] ?? ['unplanned call'];
    signals.push((params.config?.abortSignal as AbortSignal | undefined) ?? null);
    if (step === 'error') throw new Error('got status: 503 Service Unavailable');
    const streamed = step;
    async function* stream() {
        if (streamed === 'silent') { await new Promise<never>(() => {}); return; }
        if ('thenFail' in streamed) {
            for (const text of streamed.thenFail) yield { text: () => text };
            throw new Error('socket hang up');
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
import { VERBAL_PRIMARY_MODEL_ENV } from './verbalPrimaryModel';

const TECHNICAL = { intent: 'general', confidence: 0.9, answerShape: '' } as any;
const PROSE = 'Ten million vectors take about thirty gigabytes. Quantizing to int eight cuts that to about seven and a half.';
// The block split at awkward chunk boundaries: inside the sentinel, inside a cue line, between block and prose.
const CHUNKED = ['__CU', 'ES__\n1| thirty giga', 'bytes in float32\n2| int8, then shard\nTen million vectors take about ', 'thirty gigabytes. Quantizing to int eight cuts that ', 'to about seven and a half.'];
const CUES = ['thirty gigabytes in float32', 'int8, then shard'];

async function drain(gen: AsyncGenerator<string>): Promise<string[]> {
    const chunks: string[] = [];
    for await (const chunk of gen) chunks.push(chunk);
    return chunks;
}
const named = (chunks: string[]) => chunks.flatMap((c) => [...c.matchAll(/__model_source:([^_]+)__/g)].map((m) => m[1]));
const spoken = (chunks: string[]) => chunks.join('').replace(/__model_source:[^_]*__/g, '').trim();
const asked = () => generateContentStream.mock.calls.map((c) => c[0].model);

const saved = { hedge: process.env.NATIVELY_VERBAL_HEDGE, trigger: process.env.NATIVELY_VERBAL_HEDGE_TRIGGER_MS, primary: process.env[VERBAL_PRIMARY_MODEL_ENV], level: process.env.NATIVELY_GEMINI_THINKING_LEVEL };
beforeEach(() => {
    generateContentStream.mockClear();
    plan.length = 0;
    signals.length = 0;
    delete process.env.NATIVELY_VERBAL_HEDGE;              // unset = ON, the shipped default
    delete process.env.NATIVELY_VERBAL_HEDGE_TRIGGER_MS;
    delete process.env[VERBAL_PRIMARY_MODEL_ENV];
    delete process.env.NATIVELY_GEMINI_THINKING_LEVEL;
});
afterEach(() => {
    vi.useRealTimers();
    const back = (k: string, v: string | undefined) => { if (v === undefined) delete process.env[k]; else process.env[k] = v; };
    back('NATIVELY_VERBAL_HEDGE', saved.hedge); back('NATIVELY_VERBAL_HEDGE_TRIGGER_MS', saved.trigger);
    back(VERBAL_PRIMARY_MODEL_ENV, saved.primary); back('NATIVELY_GEMINI_THINKING_LEVEL', saved.level);
});

const run = (onCues: (c: string[]) => void) =>
    drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream('How much memory does it take?', undefined, TECHNICAL, undefined, undefined, undefined, undefined, onCues));

describe('hedge x cue mode', () => {
    it('A. the front wins with a chunked cue block: cues once, block gone, prose intact, winner named (hedge)', async () => {
        plan.push(CHUNKED);
        const onCues = vi.fn();
        const chunks = await run(onCues);
        expect(asked()).toEqual(['gemini-3.5-flash-lite']);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(CUES);
        expect(spoken(chunks)).toBe(PROSE);
        expect(chunks.join('')).not.toContain('__CUES__');
        expect(named(chunks).at(-1)).toBe('gemini-3.5-flash-lite (hedge)');
    });

    it('A0. control: the same answer with NO block reports [] once, so the assertion above is not vacuous', async () => {
        plan.push([PROSE]);
        const onCues = vi.fn();
        const chunks = await run(onCues);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith([]);
        expect(spoken(chunks)).toBe(PROSE);
    });

    it('B. the back wins after the trigger: cues once, the front is aborted, winner named 3.1-lite (hedge)', async () => {
        vi.useFakeTimers();
        plan.push('silent', CHUNKED);
        const onCues = vi.fn();
        const out = run(onCues);
        await vi.advanceTimersByTimeAsync(5000);
        const chunks = await out;
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(CUES);
        expect(spoken(chunks)).toBe(PROSE);
        expect(named(chunks).at(-1)).toBe('gemini-3.1-flash-lite (hedge)');
        expect(signals[0]?.aborted).toBe(true);
    });

    it('C. both legs 503, the redirected answer carries the block: cues once', async () => {
        plan.push('error', 'error', CHUNKED);
        const onCues = vi.fn();
        const chunks = await run(onCues);
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite']);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(CUES);
        expect(spoken(chunks)).toBe(PROSE);
    });

    // The once-guard: a stream that CLOSES its cue block (reports) and then dies before any prose reaches the
    // reader is a pre-token failure, so the redirect runs a second stream that opens with a block too. The
    // reader must get one report, not two. The stream ends on two letters, which
    // the fence filter's 3-character carry holds back, so no prose escapes (the block alone does not report: the early close needs the first prose character).
    const DIES_AFTER_BLOCK = { thenFail: ['__CUES__\n1| first stream cue a\n2| first stream cue b\nTe'] };

    it('D. the once-guard holds across the fallback: the first stream reports, dies with no prose, the redirect must not report again', async () => {
        plan.push(DIES_AFTER_BLOCK, CHUNKED);
        const onCues = vi.fn();
        const chunks = await run(onCues);
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['first stream cue a', 'first stream cue b']);
        expect(spoken(chunks).replace(/\[No answer[^\]]*\]/, '').trim()).toContain('Ten million vectors take about thirty gigabytes.');
    });

    // The window the early close narrows (spec 2026-09-30 cue-early-close §3.2). Once the first prose chunk has cleared the
    // filters the reader has seen the answer begin, so a failure after it is a MID-STREAM failure: withVerbalFallback
    // re-throws (its first-content guard, MAIN's contract since 2026-09-01) and generateStream shows the error under the
    // words already shown. Before the early close the parser was still holding "Ten million vectors " when this stream
    // died, nothing had reached the reader, and the same failure was a clean redirect whose cues were the REDIRECT's.
    const DIES_AFTER_FIRST_WORDS = { thenFail: ['__CUES__\n1| first stream cue a\n', 'Ten million vectors '] };

    it('D2. a stream that dies after its first prose chunk was shown is not redirected: one report with its own cue, its words, then the error', async () => {
        plan.push(DIES_AFTER_FIRST_WORDS, CHUNKED);
        const onCues = vi.fn();
        const chunks = await run(onCues);
        expect(asked()).toEqual(['gemini-3.5-flash-lite']);          // today ['gemini-3.5-flash-lite', 'gemini-3.5-flash-lite']: a redirect ran
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['first stream cue a']);   // today CUES: the redirect's block; the dead stream never reported
        expect(spoken(chunks)).toContain('Ten million');
        expect(spoken(chunks)).toContain('[No answer — the answer model failed: socket hang up]');
        expect(spoken(chunks)).not.toContain('thirty gigabytes');       // nothing of the redirect that did not run
    });

    it('D3 (S2). every leg failing before a token: through the real filter chain the sentinel arrives whole and first, as IntelligenceEngine reads it', async () => {
        plan.push('error', 'error', 'error', 'error', 'error', 'error');   // front, back, fallback: whatever order they run in
        const chunks = await run(vi.fn());
        const text = spoken(chunks);
        expect(text.startsWith(NO_ANSWER_SENTINEL)).toBe(true);
        expect(text).toMatch(/^\[No answer — .*\]$/);
    });

    // The state between D and D2 (review M1): the early close reports on "Te", the fence filter's 3-character carry
    // holds it, the stream dies with nothing shown, so the redirect runs — and the once-guard drops the redirect's block:
    // the candidate reads the DEAD stream's cue over the redirect's prose. Today the same death shows the redirect's cues.
    // The window is up to 3 characters, up to 48 for an opener the line filter holds ("I'm going to walk you through").
    const DIES_INSIDE_THE_HOLDS = { thenFail: ['__CUES__\n1| first stream cue a\n', 'Te'] };

    it("D3. a stream that dies after the early close but before its first words clear the filters is redirected: its cue over the redirect's prose", async () => {
        plan.push(DIES_INSIDE_THE_HOLDS, CHUNKED);
        const onCues = vi.fn();
        const chunks = await run(onCues);
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(['first stream cue a']);   // today CUES: the dead stream had not reported
        expect(spoken(chunks)).toContain('Ten million vectors take about thirty gigabytes.');   // the redirect's prose, as case D reads it
    });

    // Offers first, with both fixes (spec 2026-09-30 offers-before-answer §3.3): the early close reports the cues on the `_`
    // of `__MORE__`, nothing is shown until the offers block has passed, and a stream that dies inside it is a pre-token
    // failure: the redirect answers under the DEAD stream's cue (D3's state, a window as long as the offers block). It
    // passes before and after the offers fix — nothing is shown in that stretch either way — and guards the once-guard.
    const DIES_INSIDE_ITS_OFFERS = { thenFail: ['__CUES__\n1| first stream cue a\n__MORE__\n1| an offer\n'] };

    it("D4. a stream that dies inside a leading offers block is redirected: its cue over the redirect's prose, the redirect's block dropped by the once-guard", async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});   // the guard's one line for the leading block (this file has no restoreAllMocks)
        try {
            plan.push(DIES_INSIDE_ITS_OFFERS, CHUNKED);
            const onCues = vi.fn();
            const chunks = await run(onCues);
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            expect(onCues).toHaveBeenCalledTimes(1);
            expect(onCues).toHaveBeenCalledWith(['first stream cue a']);
            expect(spoken(chunks)).toContain('Ten million vectors take about thirty gigabytes.');
            expect(spoken(chunks)).not.toContain('an offer');
        } finally { warn.mockRestore(); }
    });

    it('E. hedge OFF (NATIVELY_VERBAL_HEDGE=0), the old stall race: cues once, so both policies feed the same chain', async () => {
        process.env.NATIVELY_VERBAL_HEDGE = '0';
        plan.push(CHUNKED);
        const onCues = vi.fn();
        const chunks = await run(onCues);
        expect(asked()).toEqual(['gemini-3.1-flash-lite']);
        expect(onCues).toHaveBeenCalledTimes(1);
        expect(onCues).toHaveBeenCalledWith(CUES);
        expect(spoken(chunks)).toBe(PROSE);
    });

    it('F. every leg of one answer receives the same contents, EARLIER QUESTION block included (plan review m10)', async () => {
        vi.useFakeTimers();
        plan.push('silent', CHUNKED);                                   // the front stalls, the back answers after the trigger
        const block = 'EARLIER QUESTION (asked earlier; context only, do not answer it again; answer only the question under INTERVIEWER JUST SAID):\n- Which index would you add first?';
        const out = drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream('How much memory does it take?', undefined, TECHNICAL, undefined, undefined, undefined, undefined, vi.fn(), block));
        await vi.advanceTimersByTimeAsync(5000);
        await out;
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        const texts = generateContentStream.mock.calls.map((c) => JSON.stringify(c[0].contents));
        expect(texts[1]).toBe(texts[0]);
        expect(texts[0]).toContain('EARLIER QUESTION (asked earlier');
        expect(texts[0].indexOf('EARLIER QUESTION')).toBeLessThan(texts[0].indexOf('INTERVIEWER JUST SAID'));
    });

    // The line filter (filterVerbalLines) was deleted 2026-12: it changed 0 of 2,475 in-app answers. A numbered line
    // used to lose its marker there; now the whole chain leaves it alone.
    it('G. a numbered answer passes the verbal chain unchanged (no line filter strips the list markers)', async () => {
        plan.push(['1. First point.\n2. Second point.']);
        const chunks = await run(vi.fn());
        expect(spoken(chunks)).toBe('1. First point.\n2. Second point.');
    });
});
