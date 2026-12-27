import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// initializeIpcHandlers registers every channel on ipcMain; the handler under test is read back from here.
const handlers = vi.hoisted(() => new Map<string, (event: unknown, ...args: unknown[]) => unknown>());

// Same import-time shims as LLMHelper.verbalHedge.test.ts (electron surface + Gemini SDK), with an
// ipcMain that keeps what it is handed.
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
    ipcMain: {
        handle: (channel: string, listener: (event: unknown, ...args: unknown[]) => unknown) => { handlers.set(channel, listener); },
        removeHandler: vi.fn(),
        on: vi.fn(),
    },
}));

/** What the model writes, chunk by chunk — and, when set, what its first chunk waits for. */
let reply: string[] = [];
let replyGate: Promise<void> | null = null;
/** The abort signal each SDK call was given, in call order. */
const signals: Array<AbortSignal | undefined> = [];
const generateContentStream = vi.fn(async (params: { model: string; contents: unknown; config?: Record<string, unknown> }) => {
    const chunks = reply;
    const gate = replyGate;
    signals.push(params.config?.abortSignal as AbortSignal | undefined);
    async function* stream() {
        await gate;
        for (const text of chunks) yield { text: () => text };
    }
    return stream();
});

vi.mock('@google/genai', () => ({
    GoogleGenAI: vi.fn().mockImplementation(() => ({
        models: { generateContentStream },
    })),
}));

import { initializeIpcHandlers } from './ipcHandlers';
import { LLMHelper } from './LLMHelper';
import { VERBAL_HEDGE_ENV, VERBAL_HEDGE_TRIGGER_ENV } from './llm/verbalHedge';

const FIRST_TOKEN_TIMEOUT_ENV = 'NATIVELY_FIRST_TOKEN_TIMEOUT_MS';

// "can you explain" is the intent classifier's regex tier: a verbal question, decided without a model.
const QUESTION = 'Can you explain how consistent hashing handles a node failure?';
const ANSWER = 'Consistent hashing puts keys and nodes on one ring, so when a node fails only the keys it owned move to the next node.';
// The answer with the depth offers the verbal prompt asks for (SPOKEN_LENGTH_AND_DEPTH), laid out as
// gemini-3.1-flash-lite wrote them in the 2026-09-26 replay: a blank line, the sentinel, numbered
// labels. Chunked so the sentinel straddles a boundary.
const REPLY_WITH_OFFERS = [
    'Consistent hashing puts keys and nodes on one ring, ',
    'so when a node fails only the keys it owned move to the next node.',
    '\n\n__MO',
    'RE__\n1| virtual node count trade-offs\n',
    '2| hot key handling on the ring',
];

/** A chat on a fresh handler. `type()` sends QUESTION and resolves, when its stream is over, with what the window was sent. */
function openChat() {
    const stored: string[] = [];
    const llmHelper = new LLMHelper('fake-gemini-key');
    initializeIpcHandlers({
        processingHelper: { getLLMHelper: () => llmHelper },
        getIntelligenceManager: () => ({
            addTranscript: () => {},
            getFormattedContext: () => '',
            addAssistantMessage: (text: string) => { stored.push(text); },
            logUsage: () => {},
        }),
        getRAGManager: (): null => null,
        getFadeManager: () => ({ onStateChange: () => {} }),
    } as any);
    const handler = handlers.get('gemini-chat-stream')!;
    return {
        /** What the handler stored as the assistant's messages. */
        stored,
        async type() {
            const sent: Array<[channel: string, payload: unknown]> = [];
            await handler({ sender: { send: (channel: string, payload?: unknown) => { sent.push([channel, payload]); } } }, QUESTION);
            const on = (channel: string) => sent.filter(([c]) => c === channel).map(([, payload]) => payload as string);
            return { bubble: on('gemini-stream-token').join(''), modelLabels: on('gemini-stream-source') };
        },
    };
}

/**
 * Type a question whose reply is held back, then a newer one, which replaces it; then let the first
 * reply come. Resolves, when the replaced question's stream is over, with what its window was sent.
 */
async function replaceWhileWaiting() {
    const chat = openChat();
    let release!: () => void;
    replyGate = new Promise<void>((resolve) => { release = resolve; });
    const replaced = chat.type();
    await vi.waitFor(() => expect(generateContentStream).toHaveBeenCalledTimes(1));
    replyGate = null;
    await chat.type();
    release();
    return replaced;
}

/**
 * A typed chat question that is not a coding one is answered with the verbal prompt
 * (gemini-chat-stream → streamVerbalWithGeminiFlash), and that prompt tells the model to list the
 * depth it left out after a `__MORE__` sentinel. The hands-free path strips that block
 * (WhatToAnswerLLM); this path sends its tokens to the chat bubble, the phone mirror and the
 * session history, so it has to strip it too.
 */
describe('a typed question answered on the verbal path (gemini-chat-stream)', () => {
    // The shipped defaults, pinned: unset is the hedge on (its winner's label is what the replaced-question
    // cases read) and the stall race's usual first-token clock; one case sets both.
    const saved = { hedge: process.env[VERBAL_HEDGE_ENV], trigger: process.env[VERBAL_HEDGE_TRIGGER_ENV], firstToken: process.env[FIRST_TOKEN_TIMEOUT_ENV] };
    const restore = (name: string, value: string | undefined) => { if (value === undefined) delete process.env[name]; else process.env[name] = value; };
    beforeEach(() => {
        handlers.clear();
        generateContentStream.mockClear();
        signals.length = 0;
        reply = REPLY_WITH_OFFERS;
        replyGate = null;
        delete process.env[VERBAL_HEDGE_ENV];
        delete process.env[VERBAL_HEDGE_TRIGGER_ENV];
        delete process.env[FIRST_TOKEN_TIMEOUT_ENV];
    });
    afterEach(() => {
        restore(VERBAL_HEDGE_ENV, saved.hedge);
        restore(VERBAL_HEDGE_TRIGGER_ENV, saved.trigger);
        restore(FIRST_TOKEN_TIMEOUT_ENV, saved.firstToken);
    });

    it('shows the answer without the __MORE__ offers block', async () => {
        const { bubble } = await openChat().type();
        expect(bubble.trimEnd()).toBe(ANSWER);
    });

    it('stores the answer without the block, so later prompts do not inherit it', async () => {
        const chat = openChat();
        await chat.type();
        expect(chat.stored.map((text) => text.trimEnd())).toEqual([ANSWER]);
    });

    // The hedge announces its winner as `__model_source:<model> (hedge)__`, one chunk that ENDS in the
    // first two characters of `__MORE__` — what a block guard holds back. The label must not pay for the guard.
    it('still names the model that answered', async () => {
        const { modelLabels } = await openChat().type();
        expect(modelLabels.at(-1)).toBe('gemini-3.5-flash-lite (hedge)');
    });

    // A question typed while the one before it still waits for its first word replaces it. The replaced
    // stream's winner is announced after that, and must not rename the model under the newer answer.
    it('announces no model for a question a newer one has replaced', async () => {
        const { modelLabels } = await replaceWhileWaiting();
        // The first label is the selection's, sent as the question starts — before it was replaced.
        expect(modelLabels.slice(1)).toEqual([]);
    });

    it('aborts the request of a question a newer one has replaced', async () => {
        await replaceWhileWaiting();
        expect(signals[0]?.aborted).toBe(true);
    });

    // Other selections, and NATIVELY_VERBAL_HEDGE=0, take the stall race, which names its fallback in a
    // token BEFORE it sends the fallback request: a question replaced during the stall must stop there.
    it('sends no fallback request for a question a newer one replaced during a stall', async () => {
        process.env[VERBAL_HEDGE_ENV] = '0';
        process.env[FIRST_TOKEN_TIMEOUT_ENV] = '300';
        const chat = openChat();
        replyGate = new Promise<void>(() => {});   // the primary stalls: its first chunk never comes
        const replaced = chat.type();
        await vi.waitFor(() => expect(generateContentStream).toHaveBeenCalledTimes(1));
        replyGate = null;
        await chat.type();                           // the newer question: one request, answered at once
        await replaced;                              // the first one's stall fires at 300 ms
        expect(generateContentStream).toHaveBeenCalledTimes(2);
    });
});
