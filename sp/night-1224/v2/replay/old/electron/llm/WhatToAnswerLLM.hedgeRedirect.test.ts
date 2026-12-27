// The verbal redirect under the hedge (the default since f745d7e): the real WhatToAnswerLLM over the real
// LLMHelper, only the Gemini SDK stubbed (the harness of WhatToAnswerLLM.answeringModel.test.ts). When the
// hedge's winner dies before any of its words clear the filters, withVerbalFallback redirects to "the Flash
// Lite that did NOT just fail": that model must be the one the SDK is asked next, and the one the log names.
// Found by the Opus review of feat/whole-turn-answers (2026-09-30, hedgeCues cases D and D3).
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

/**
 * The SDK per call, in call order: 'error' is a 503 before any token (the request itself rejects, as the
 * SDK's does), { thenFail } streams its chunks and then drops the connection, anything else is the chunks.
 */
const plan: Array<'error' | string[] | { thenFail: string[] }> = [];
let afterFirstLeg: (() => void) | undefined;   // runs once the first SDK call has streamed all its chunks
const generateContentStream = vi.fn(async (_params: { model: string; config?: { thinkingConfig?: { thinkingLevel?: string } } }) => {
    const step = plan[generateContentStream.mock.calls.length - 1] ?? ['unplanned call'];
    if (step === 'error') throw new Error('got status: 503 Service Unavailable');
    const streamed = step;   // typed without 'error', which the closure below would otherwise forget
    async function* stream() {
        if ('thenFail' in streamed) {
            for (const text of streamed.thenFail) yield { text: () => text };
            throw new Error('socket hang up');
        }
        for (const text of streamed) yield { text: () => text };
        if (afterFirstLeg && generateContentStream.mock.calls.length === 1) afterFirstLeg();
    }
    return stream();
});
vi.mock('@google/genai', () => ({
    GoogleGenAI: vi.fn().mockImplementation(() => ({ models: { generateContentStream } })),
}));

import { LLMHelper } from '../LLMHelper';
import { WhatToAnswerLLM } from './WhatToAnswerLLM';
import { VERBAL_PRIMARY_MODEL_ENV } from './verbalPrimaryModel';

const TECHNICAL = { intent: 'general', confidence: 0.9, answerShape: '' } as any;
const asked = () => generateContentStream.mock.calls.map((c) => c[0].model);
/** "model:LEVEL" per SDK call, in call order — the thinking level each leg was actually sent. */
const levels = () => generateContentStream.mock.calls.map((c) => `${c[0].model}:${c[0].config?.thinkingConfig?.thinkingLevel}`);
const named = (chunks: string[]) => chunks.flatMap((c) => [...c.matchAll(/__model_source:([^_]+)__/g)].map((m) => m[1]));
const spoken = (chunks: string[]) => chunks.join('').replace(/__model_source:[^_]*__/g, '').trim();

async function drain(gen: AsyncGenerator<string>): Promise<string[]> {
    const chunks: string[] = [];
    for await (const chunk of gen) chunks.push(chunk);
    return chunks;
}

const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', VERBAL_PRIMARY_MODEL_ENV, 'NATIVELY_GEMINI_THINKING_LEVEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
beforeEach(() => {
    generateContentStream.mockClear();
    plan.length = 0;
    afterFirstLeg = undefined;
    for (const k of ENV) delete process.env[k];   // NATIVELY_VERBAL_HEDGE unset = ON, the shipped default
});
afterEach(() => {
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

describe('the verbal redirect under the hedge', () => {
    it('the winner 3.5-lite dies before its first words clear the filters: the redirect asks 3.1-lite first, the model its log line names', async () => {
        // 'The' is still in filterCodeFences' 3-character carry when the socket drops: the reader saw nothing.
        plan.push({ thenFail: ['The'] }, ['The redirect answered.']);
        const warn = vi.spyOn(console, 'warn');
        try {
            const chunks = await drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream('How would you shard this?', undefined, TECHNICAL));
            const redirect = warn.mock.calls.map((c) => c.join(' ')).find((l) => l.includes('redirecting to'));
            expect(redirect).toMatch(/verbal primary failed before first token \(socket hang up\) — redirecting to gemini-3\.1-flash-lite$/);
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            expect(spoken(chunks)).toBe('The redirect answered.');
            expect(named(chunks).at(-1)).toBe('gemini-3.1-flash-lite (hedge)');
        } finally {
            warn.mockRestore();
        }
    });

    it("the redirect's front 3.1-lite 503s before its first token: the round's back is 3.5-lite, started at once", async () => {
        plan.push({ thenFail: ['The'] }, 'error', ['The back answered.']);
        const chunks = await drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream('How would you shard this?', undefined, TECHNICAL));
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite']);
        expect(spoken(chunks)).toBe('The back answered.');
        expect(named(chunks).at(-1)).toBe('gemini-3.5-flash-lite (hedge)');
    });

    // Review of 56d113b7 (2026-10-23): the level followed the race position, so the reordered round ran
    // 3.1-lite at HIGH and 3.5-lite at LOW — a pairing nobody measured. The level belongs to the model.
    it('each model keeps its own thinking level when the redirect reorders the round: 3.5-lite HIGH, 3.1-lite LOW', async () => {
        plan.push({ thenFail: ['The'] }, 'error', ['The back answered.']);
        await drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream('How would you shard this?', undefined, TECHNICAL));
        expect(levels()).toEqual(['gemini-3.5-flash-lite:HIGH', 'gemini-3.1-flash-lite:LOW', 'gemini-3.5-flash-lite:HIGH']);
    });

    it('the normal round is unchanged: 3.5-lite HIGH in front, 3.1-lite LOW behind', async () => {
        plan.push('error', ['The back answered.']);
        await drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream('How would you shard this?', undefined, TECHNICAL));
        expect(levels()).toEqual(['gemini-3.5-flash-lite:HIGH', 'gemini-3.1-flash-lite:LOW']);
    });
});

// RH09 (flight n5, 2026-12-16): the hedge's winner wrote only an offers block. The filters removed it and the
// stream ended normally with no visible text, which withVerbalFallback did not treat as a failure: the user got
// "Could you repeat that?". An empty normal end now takes the same redirect a pre-token failure takes.
describe('the verbal redirect when the primary ends with no answer text', () => {
    const OFFERS_ONLY = ['__MORE__\n1| trade-offs of vnode count\n2| hot-key handling on the ring\n'];
    const ask = async (onSuggestions?: (s: unknown[]) => void, signal?: AbortSignal) =>
        drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream(
            'How would you shard this?', undefined, TECHNICAL, undefined, undefined, onSuggestions as any, undefined, undefined, undefined, signal));
    const endedEmpty = (spy: { mock: { calls: unknown[][] } }) => spy.mock.calls.map((c) => c.join(' ')).filter((l) => l.includes('ended with no answer text'));

    it('1. an offers-only primary: the other Flash Lite is asked, its text is the answer, the (fallback) label is yielded, the line is logged', async () => {
        plan.push(OFFERS_ONLY, ['The redirect answered.']);
        const warn = vi.spyOn(console, 'warn');
        try {
            const chunks = await ask();
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            expect(spoken(chunks)).toBe('The redirect answered.');
            expect(named(chunks)).toContain('gemini-3.1-flash-lite (fallback)');
            expect(endedEmpty(warn).join('\n')).toMatch(/\[WhatToAnswerLLM\] verbal primary ended with no answer text — redirecting to gemini-3\.1-flash-lite$/m);
        } finally {
            warn.mockRestore();
        }
    });

    // Whitespace is not model text: the raw stream carried none, so this is not RH09 (the filters removed nothing) and today's handling stays.
    it('2. a whitespace-only primary is NOT redirected (the raw stream carried no model text)', async () => {
        const warn = vi.spyOn(console, 'warn');
        try {
            plan.push(['   \n  '], ['must not be asked']);
            await ask();
            expect(asked()).toEqual(['gemini-3.5-flash-lite']);
            expect(endedEmpty(warn)).toEqual([]);
        } finally {
            warn.mockRestore();
        }
    });

    it('2b. a raw stream with no chunks at all (the hedge\'s both-empty): its own two legs only, no redirect', async () => {
        const warn = vi.spyOn(console, 'warn');
        try {
            plan.push([], [], ['must not be asked']);
            await ask();
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            expect(endedEmpty(warn)).toEqual([]);
        } finally {
            warn.mockRestore();
        }
    });

    it('3. the fallback ends empty too: no third request, and nothing is spoken', async () => {
        plan.push(OFFERS_ONLY, OFFERS_ONLY, ['must not be asked']);
        const chunks = await ask();
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        expect(spoken(chunks)).toBe('');
    });

    it('4. a primary with real text is not redirected', async () => {
        plan.push(['The primary answered.'], ['must not be asked']);
        const chunks = await ask();
        expect(asked()).toEqual(['gemini-3.5-flash-lite']);
        expect(spoken(chunks)).toBe('The primary answered.');
    });

    it('5. an aborted answer with an empty primary is not redirected', async () => {
        const ctl = new AbortController();
        afterFirstLeg = () => ctl.abort();
        plan.push(OFFERS_ONLY, ['must not be asked']);
        await ask(undefined, ctl.signal).catch((): void => undefined);
        expect(asked()).toEqual(['gemini-3.5-flash-lite']);
    });

    // Pins today's behaviour: the once-guard keeps the PRIMARY's offers (reported first); the fallback's own offers block is dropped.
    it("6. onSuggestions fires exactly once, with the offers-only primary's offers (the fallback's are dropped)", async () => {
        plan.push(OFFERS_ONLY, ['The redirect answered.\n__MORE__\n1| second offers block\n']);
        const onSuggestions = vi.fn();
        await ask(onSuggestions);
        expect(onSuggestions).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(onSuggestions.mock.calls[0][0])).toContain('vnode count');
        expect(JSON.stringify(onSuggestions.mock.calls[0][0])).not.toContain('second offers block');
    });

    // Review finding 1: the offers-only primary had already reported an EMPTY cue list, and the cue once-guard then dropped the fallback's real cues.
    it("7. cue rule sent: the offers-only primary's empty cues do not swallow the fallback's cue block; onCues gets the fallback's cues once", async () => {
        plan.push(OFFERS_ONLY, ['__CUES__\n1| thirty gigabytes in float32\n2| int8, then shard\nThe redirect answered.']);
        const onCues = vi.fn();
        const chunks = await drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream(
            '[INTERVIEWER]: Name the layers, the caches, the queues', undefined, TECHNICAL, undefined, undefined, undefined, undefined, onCues));
        expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
        expect(spoken(chunks)).toBe('The redirect answered.');
        // The primary's empty report comes first (as on the restart path); the fallback's real cues arrive once, last.
        const real = onCues.mock.calls.map((c) => c[0] as string[]).filter((c) => c.length > 0);
        expect(real).toEqual([['thirty gigabytes in float32', 'int8, then shard']]);
        expect(onCues.mock.calls.at(-1)![0]).toEqual(real[0]);
    });
});
