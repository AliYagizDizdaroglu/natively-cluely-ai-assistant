import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// q4-1212 T2: the REAL gemini-chat-stream handler (typed verbal branch), fed a model reply through the mocked SDK, with the answer guard on.
// Scaffolding as in ipcHandlers.typedVerbal.test.ts. The ONLY thing replaced is the Gemini SDK; the handler, LLMHelper and the guard are real.
const handlers = vi.hoisted(() => new Map<string, (event: unknown, ...args: unknown[]) => unknown>());

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => { handlers.set(channel, listener); }, removeHandler: vi.fn(), on: vi.fn() },
}));

let reply: string[] = [];
const generateContentStream = vi.fn(async () => {
    const chunks = reply;
    async function* stream() { for (const text of chunks) yield { text: () => text }; }
    return stream();
});
vi.mock('@google/genai', () => ({ GoogleGenAI: vi.fn().mockImplementation(() => ({ models: { generateContentStream } })) }));

import { initializeIpcHandlers } from './ipcHandlers';
import { LLMHelper } from './LLMHelper';
import { VERBAL_HEDGE_ENV, VERBAL_HEDGE_TRIGGER_ENV } from './llm/verbalHedge';
import { ANSWER_GUARD_ENV } from './llm/answerGuard';

const QUESTION = 'Can you explain how consistent hashing handles a node failure?';
const ANSWER = 'Consistent hashing puts keys and nodes on one ring, so when a node fails only the keys it owned move to the next node.';

async function type(): Promise<{ bubble: string; stored: string[]; count: (c: string) => number }> {
    const stored: string[] = [];
    const llmHelper = new LLMHelper('fake-gemini-key');
    initializeIpcHandlers({
        processingHelper: { getLLMHelper: () => llmHelper },
        getIntelligenceManager: () => ({ addTranscript: () => {}, getFormattedContext: () => '', addAssistantMessage: (t: string) => { stored.push(t); }, logUsage: () => {} }),
        getRAGManager: (): null => null,
        getFadeManager: () => ({ onStateChange: () => {} }),
    } as any);
    const sent: Array<[string, unknown]> = [];
    await handlers.get('gemini-chat-stream')!({ sender: { send: (c: string, p?: unknown) => { sent.push([c, p]); } } }, QUESTION);
    return { bubble: sent.filter(([c]) => c === 'gemini-stream-token').map(([, p]) => p as string).join(''), stored, count: (c) => sent.filter(([x]) => x === c).length };
}

describe('gemini-chat-stream with the answer guard on (real handler, mocked SDK)', () => {
    const saved = { hedge: process.env[VERBAL_HEDGE_ENV], trigger: process.env[VERBAL_HEDGE_TRIGGER_ENV], guard: process.env[ANSWER_GUARD_ENV] };
    const restore = (n: string, v: string | undefined) => { if (v === undefined) delete process.env[n]; else process.env[n] = v; };
    beforeEach(() => {
        handlers.clear();
        generateContentStream.mockClear();
        delete process.env[VERBAL_HEDGE_ENV];
        delete process.env[VERBAL_HEDGE_TRIGGER_ENV];
        process.env[ANSWER_GUARD_ENV] = '1';
    });
    afterEach(() => { restore(VERBAL_HEDGE_ENV, saved.hedge); restore(VERBAL_HEDGE_TRIGGER_ENV, saved.trigger); restore(ANSWER_GUARD_ENV, saved.guard); });

    it('a clean answer reaches the bubble and the history byte-identical', async () => {
        reply = [ANSWER.slice(0, 30), ANSWER.slice(30)];
        const { bubble, stored } = await type();
        expect(bubble).toBe(ANSWER);
        expect(stored).toEqual([ANSWER]);
    });
    it('a thinking head is stripped from the bubble and the history; done once, no error', async () => {
        reply = ['Thinking...\n\n', ANSWER];
        const { bubble, stored, count } = await type();
        expect(bubble).toBe(ANSWER);
        expect(stored).toEqual([ANSWER]);
        expect(count('gemini-stream-done')).toBe(1);
        expect(count('gemini-stream-error')).toBe(0);
    });
    it('a recall answer naming the interviewer passes untouched', async () => {
        const recall = 'The interviewer asked how consistent hashing handles a node failure, and you said only the owned keys move.';
        reply = [recall.slice(0, 20), recall.slice(20)];
        const { bubble, stored } = await type();
        expect(bubble).toBe(recall);
        expect(stored).toEqual([recall]);
    });
    it('an answer that is only a thinking line is shown as written, not replaced by a no-answer; done once, no error', async () => {
        const only = 'Thinking... how consistent hashing handles a node failure.';
        reply = [only];
        const { bubble, stored, count } = await type();
        expect(bubble).toBe(only);
        expect(stored).toEqual([only]);
        expect(count('gemini-stream-done')).toBe(1);
        expect(count('gemini-stream-error')).toBe(0);
    });
    it('the guard off shows the thinking head raw', async () => {
        process.env[ANSWER_GUARD_ENV] = '0';
        reply = ['Thinking...\n\n', ANSWER];
        const { bubble } = await type();
        expect(bubble).toBe(`Thinking...\n\n${ANSWER}`);
    });
});
