// fix-1119 A: the real WhatToAnswerLLM over the real LLMHelper, only the Gemini SDK stubbed. The hedge's winner dies after its first
// words (2026-11-17 EF01); LLMHelper re-asks the other Flash Lite and yields ANSWER_RESTART; the text after it must run through a
// FRESH filter chain (its own cue block reported, its own words counted) and the reader's answer is the re-ask's alone.
// The generation's answer signal is passed (review C1): only callers that carry one are re-asked.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

/** Per call, in call order: 'error' = 503 before any token; { thenFail } = its chunks, then the connection drops; else the chunks. */
const plan: Array<'error' | string[] | { thenFail: string[] }> = [];
const generateContentStream = vi.fn(async (_params: { model: string }) => {
    const step = plan[generateContentStream.mock.calls.length - 1] ?? ['unplanned call'];
    if (step === 'error') throw new Error('got status: 503 Service Unavailable');
    const streamed = step;
    async function* stream() {
        if ('thenFail' in streamed) {
            for (const text of streamed.thenFail) yield { text: () => text };
            throw new Error('Incomplete JSON segment at the end');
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
import { ANSWER_RESTART } from './streamTaps';

const TECHNICAL = { intent: 'general', confidence: 0.9, answerShape: '' } as any;
const QUESTION = 'What is the difference between a Docker image and a container?';
const asked = () => generateContentStream.mock.calls.map((c) => c[0].model);
const spoken = (chunks: string[]) => chunks.join('').replace(/__model_source:[^_]*__/g, '').trim();
async function drain(gen: AsyncGenerator<string>): Promise<string[]> {
    const chunks: string[] = [];
    for await (const chunk of gen) chunks.push(chunk);
    return chunks;
}
const DEAD = { thenFail: ['__CUES__\n1| Image is a template\n\n', 'An image is the read-only template. ', 'A contai'] };
const REASK = ['__CUES__\n1| Container runs an image\n\n', 'A container is a running instance of an image. ', 'It adds a writable layer.'];

const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_VERBAL_PRIMARY_MODEL', 'NATIVELY_GEMINI_THINKING_LEVEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
beforeEach(() => { generateContentStream.mockClear(); plan.length = 0; for (const k of ENV) delete process.env[k]; });
afterEach(() => { for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } });

describe('fix-1119 A: a mid-answer death restarts the answer through a fresh filter chain', () => {
    it('W1: one sentinel; after it only the re-ask, its own cues reported, one budget line for its words, no failure', async () => {
        plan.push(DEAD, REASK);
        const cues: string[][] = [];
        const log = vi.spyOn(console, 'log');
        const err = vi.spyOn(console, 'error');
        try {
            const chunks = await drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key'))
                .generateStream(QUESTION, undefined, TECHNICAL, undefined, false, undefined, undefined, (c) => cues.push(c), undefined, new AbortController().signal));
            expect(asked()).toEqual(['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite']);
            const at = chunks.indexOf(ANSWER_RESTART);
            expect(chunks.filter((c) => c === ANSWER_RESTART)).toHaveLength(1);
            expect(spoken(chunks.slice(0, at))).toContain('read-only template');
            expect(spoken(chunks.slice(at + 1))).toBe('A container is a running instance of an image. It adds a writable layer.');
            expect(chunks.slice(at + 1).some((c) => c === '__model_source:gemini-3.1-flash-lite (fallback)__')).toBe(true);
            expect(cues).toHaveLength(2);
            expect(cues[1].join(' ')).toContain('Container runs an image');
            const budget = log.mock.calls.map((c) => c.join(' ')).filter((l) => l.startsWith('[Answer] budget:'));
            expect(budget).toEqual(['[Answer] budget: words=14 cut=no allowance=no']);
            expect(err.mock.calls.some((c) => String(c[0]).includes('Stream failed'))).toBe(false);
        } finally { log.mockRestore(); err.mockRestore(); }
    });

    it('W2: the re-ask fails: today\'s handling — the partial, then the failure text; no sentinel', async () => {
        plan.push(DEAD, 'error');
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        try {
            const chunks = await drain(new WhatToAnswerLLM(new LLMHelper('fake-gemini-key'))
                .generateStream(QUESTION, undefined, TECHNICAL, undefined, false, undefined, undefined, undefined, undefined, new AbortController().signal));
            expect(chunks).not.toContain(ANSWER_RESTART);
            expect(spoken(chunks)).toContain('read-only template');
            expect(chunks.at(-1)).toBe(`${NO_ANSWER_SENTINEL}the answer model failed: Incomplete JSON segment at the end]`);
            expect(err.mock.calls.filter((c) => String(c[0]).includes('Stream failed'))).toHaveLength(1);
        } finally { err.mockRestore(); warn.mockRestore(); }
    });
});
