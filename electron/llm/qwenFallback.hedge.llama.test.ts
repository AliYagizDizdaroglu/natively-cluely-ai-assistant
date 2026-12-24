// q4-1210 Task 8: the hedge's local leg on llama-server (NATIVELY_LOCAL_LLAMA=1). The real LLMHelper hedge over a stubbed Gemini SDK and a
// stubbed fetch (llama-server's SSE), on a fake clock; llamaServer's state is the test's variable. Nothing is spawned.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
vi.mock('@google/genai', async () => (await import('./hedgeTestKit')).sdkModule());
const srv = vi.hoisted(() => ({ state: 'ready' as string }));
// startLlama never settles here: a meeting start stays "loading" for the whole test (T7b).
vi.mock('./llamaServer', async (orig) => ({ ...(await orig<typeof import('./llamaServer')>()), llamaState: () => srv.state, startLlama: () => new Promise<void>(() => undefined) }));

import { LLMHelper, GEMINI_FLASH_MODEL, GEMINI_FLASH_FALLBACK_MODEL } from '../LLMHelper';
import { WhatToAnswerLLM } from './WhatToAnswerLLM';
import { AnswerTimeoutError } from './AnswerTimeoutError';
import { qwenBreakerReset, qwenBreakerFailure, qwenBreakerEntry, setBackupForTest, qwenMeetingStart } from './qwenFallback';
import { llamaConfig, localLlamaEnabled } from './llamaServer';
import { plan, resetSdk, sdkModels, captureConsole, generateContentStream, type SdkStep } from './hedgeTestKit';
import { CUE_RULE } from './prompts';
import { setPromptArchiveSink } from './promptCapture';

const MSG = 'How would you shard this?';
const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_LOCAL_LLAMA', 'NATIVELY_LLAMA_PORT', 'NATIVELY_QWEN_START_MS', 'NATIVELY_QWEN_STALL_MS', 'NATIVELY_GEMINI_THINKING_LEVEL', 'NATIVELY_VERBAL_PRIMARY_MODEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
let cons: ReturnType<typeof captureConsole>;
let fetched: Array<{ url: string; body: any; signal?: AbortSignal }>;
const enc = new TextEncoder();
const sse = (pieces: string[]) => pieces.map((p) => `data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`).join('')
    + `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }], timings: { prompt_n: 100, prompt_ms: 50, predicted_n: 5, predicted_ms: 100 } })}\n\ndata: [DONE]\n\n`;
let llamaReply = ['A llama answer.'];
const fetchStub = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    fetched.push({ url: u, body: init?.body ? JSON.parse(String(init.body)) : undefined, signal: init?.signal as AbortSignal | undefined });
    if (u === 'http://127.0.0.1:8092/v1/chat/completions') return new Response(new ReadableStream({ start(c) { c.enqueue(enc.encode(sse(llamaReply))); c.close(); } }), { status: 200 });
    return new Response('{}', { status: 200 });
});
const llamaCalls = () => fetched.filter((f) => f.url.includes('/v1/chat/completions'));
const ollamaCalls = () => fetched.filter((f) => f.url.includes(':11434'));

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-10T00:00:00Z'));
    for (const k of ENV) delete process.env[k];
    process.env.NATIVELY_QWEN_FALLBACK = '1';
    process.env.NATIVELY_LOCAL_LLAMA = '1';
    process.env.NATIVELY_QWEN_START_MS = '10000';
    srv.state = 'ready'; llamaReply = ['A llama answer.'];
    setBackupForTest('llama');
    resetSdk(); fetched = []; fetchStub.mockClear();
    vi.stubGlobal('fetch', fetchStub);
    cons = captureConsole();
    qwenBreakerReset();
    cons.lines.length = 0;
});
afterEach(() => {
    cons.restore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});
const has = (re: RegExp) => cons.lines.some((l) => re.test(l));
const spoken = (chunks: string[]) => chunks.join('').replace(/__model_source:[^_]*__/g, '').trim();
const named = (chunks: string[]) => chunks.flatMap((c) => [...c.matchAll(/__model_source:([^_]+)__/g)].map((m) => m[1]));

/** One whole answer (WhatToAnswerLLM over the real hedge) on the fake clock. */
async function answer(sdk: SdkStep[], opts: { advance?: (ms: number) => Promise<void>; ms?: number } = {}) {
    resetSdk(); plan.push(...sdk);
    const ctl = new AbortController();
    const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(30000)), 30000);
    const gen = new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream(MSG, undefined, { intent: 'general', confidence: 0.9, answerShape: '' } as any, undefined, false, undefined, undefined, undefined, undefined, ctl.signal);
    const chunks: string[] = []; let error: Error | null = null;
    const finished = (async () => { try { for await (const c of gen) chunks.push(c); } catch (e) { error = e as Error; } clearTimeout(cap); })();
    await vi.advanceTimersByTimeAsync(opts.ms ?? 31000);
    await finished;
    return { chunks, error: error as Error | null };
}
const openBreaker = () => { for (let i = 0; i < 3; i++) qwenBreakerFailure('overload'); qwenBreakerEntry(); };

describe('the leg on llama-server', () => {
    it('ready, both Gemini legs stall: the leg POSTs to llama-server (never Ollama), its pieces are the answer, the start line names the gguf', async () => {
        const { chunks } = await answer(['stall', 'stall']);
        expect(spoken(chunks)).toBe('A llama answer.');
        expect(named(chunks).at(-1)).toBe('qwen-local (hedge)');
        expect(llamaCalls()).toHaveLength(1);
        expect(llamaCalls()[0].body.messages[0]).toMatchObject({ role: 'system' });
        expect(ollamaCalls()).toHaveLength(0);
        const model = require('path').basename(llamaConfig({}, 'C:\\h').model);
        expect(has(new RegExp(`qwen leg: start reason=stall round=first model=${model.replace(/\./g, '\\.')} at 10000ms$`))).toBe(true);
        expect(has(/qwen leg: done promptTok=100 promptMs=50 evalTok=5 evalMs=100 doneReason=stop reasoningChars=0$/)).toBe(true);
    });
    it('the port comes from NATIVELY_LLAMA_PORT', async () => {
        process.env.NATIVELY_LLAMA_PORT = '9123';
        await answer(['stall', 'stall']);
        expect(fetched.some((f) => f.url === 'http://127.0.0.1:9123/v1/chat/completions')).toBe(true);
    });
    it('not ready (loading), both stall: the gate declines with `skipped reason=llama-loading`, no request is made to either server', async () => {
        srv.state = 'loading';
        await answer(['stall', 'stall']);
        expect(has(/qwen leg: skipped reason=llama-loading want=stall$/)).toBe(true);
        expect(llamaCalls()).toHaveLength(0);
        expect(ollamaCalls()).toHaveLength(0);
        expect(has(/qwen leg: start/)).toBe(false);
    });
    it.each(['warming', 'down', 'unavailable', 'off'])('state %s declines too (reason llama-%s)', async (st) => {
        srv.state = st;
        await answer(['stall', 'stall']);
        expect(has(new RegExp(`qwen leg: skipped reason=llama-${st} want=stall$`))).toBe(true);
        expect(llamaCalls()).toHaveLength(0);
    });
    it('the flag OFF ("0"; q4-default: an unset flag is ON): the Ollama leg exactly as before (llamaState is never consulted: a "down" server does not decline it)', async () => {
        process.env.NATIVELY_LOCAL_LLAMA = '0';
        srv.state = 'down';
        await answer(['stall', 'stall']);
        expect(has(/qwen leg: start reason=stall/)).toBe(true);
        expect(ollamaCalls().some((f) => f.url.endsWith('/api/chat'))).toBe(true);
        expect(llamaCalls()).toHaveLength(0);
    });
});

describe('q4-1214 B: the cue rule moves to the user message on the llama leg only', () => {
    const CUE_MSG = 'Walk me through how you would design the cache, the queue, and the retry policy.';   // cueRuleApplies: true (a comma, a standalone "and")
    const run = async (msg: string, llama: boolean) => {
        if (!llama) { process.env.NATIVELY_LOCAL_LLAMA = '0'; srv.state = 'down'; }
        resetSdk(); plan.push('stall', 'stall');
        const ctl = new AbortController();
        const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(30000)), 30000);
        const gen = new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream(msg, undefined, { intent: 'general', confidence: 0.9, answerShape: '' } as any, undefined, false, undefined, undefined, undefined, undefined, ctl.signal);
        const finished = (async () => { try { for await (const _ of gen) { /* drain */ } } catch { /* the stalled legs may end the answer */ } clearTimeout(cap); })();
        await vi.advanceTimersByTimeAsync(31000);
        await finished;
    };
    const geminiSystems = () => generateContentStream.mock.calls.map((c) => (c[0] as any).config?.systemInstruction as string);

    it('llama leg: the system message has no cue rule, the user message opens with it; Gemini keeps the rule in its system message', async () => {
        await run(CUE_MSG, true);
        const body = llamaCalls()[0].body;
        expect(body.messages[0].content.includes('[CUES FIRST]')).toBe(false);
        expect(body.messages[1].content.startsWith(CUE_RULE.trim())).toBe(true);
        const gem = geminiSystems();
        expect(gem.length).toBeGreaterThan(0);
        for (const s of gem) expect(s.includes(CUE_RULE)).toBe(true);
    });
    it('the interview archive gets the exact two strings llama-server was sent (the cue rule moved to the user turn)', async () => {
        const lines: any[] = [];
        setPromptArchiveSink((l) => lines.push(l));
        try { await run(CUE_MSG, true); } finally { setPromptArchiveSink(null); }
        const [sys, user] = llamaCalls()[0].body.messages;
        const mine = lines.filter((l) => l.leg === 'qwen-llama');
        expect(mine).toHaveLength(1);
        expect(mine[0]).toMatchObject({ system: sys.content, user: user.content });
        expect(mine[0].user.startsWith(CUE_RULE.trim())).toBe(true);
        expect(mine[0].system).not.toContain('[CUES FIRST]');
    });
    it('llama leg: a cue and a non-cue question send the same system message', async () => {
        await run(CUE_MSG, true);
        const cueSystem = llamaCalls()[0].body.messages[0].content;
        fetched = []; fetchStub.mockClear(); qwenBreakerReset(); generateContentStream.mockClear();
        await run(MSG, true);
        expect(llamaCalls()[0].body.messages[0].content).toBe(cueSystem);
    });
    it('Ollama leg (flag off): exactly the original pair, the cue rule still in the system message', async () => {
        await run(CUE_MSG, false);
        const chat = ollamaCalls().find((f) => f.url.endsWith('/api/chat'))!;
        const sys = chat.body.messages.find((m: any) => m.role === 'system').content;
        const usr = chat.body.messages.find((m: any) => m.role === 'user').content;
        expect(sys.includes(CUE_RULE)).toBe(true);
        expect(usr.startsWith(CUE_RULE.trim())).toBe(false);
    });
});

describe('B3: the breaker-back with the server not ready', () => {
    it('breaker OPEN + loading at entry: the back is 3.1-lite, with `skipped reason=llama-loading want=breaker-back`', async () => {
        openBreaker();
        srv.state = 'loading';
        cons.lines.length = 0;
        const { chunks } = await answer([{ delay: 9000, chunks: ['Slow front.'] }, { delay: 500, chunks: ['Back answered.'] }]);
        expect(has(/qwen leg: skipped reason=llama-loading want=breaker-back$/)).toBe(true);
        expect(has(/verbal hedge: front=gemini-3\.5-flash-lite back=gemini-3\.1-flash-lite trigger=\d+ms$/)).toBe(true);
        expect(sdkModels()).toEqual([GEMINI_FLASH_FALLBACK_MODEL, GEMINI_FLASH_MODEL]);
        expect(spoken(chunks)).toBe('Back answered.');
        expect(llamaCalls()).toHaveLength(0);
    });
    it('breaker OPEN + ready: the back IS the llama leg (the entry line says so)', async () => {
        openBreaker();
        cons.lines.length = 0;
        const { chunks } = await answer([{ delay: 9000, chunks: ['Slow front.'] }]);
        expect(has(/verbal hedge: front=gemini-3\.5-flash-lite back=qwen-local trigger=\d+ms$/)).toBe(true);
        expect(spoken(chunks)).toBe('A llama answer.');
        expect(llamaCalls()).toHaveLength(1);
    });
    it('the state flips to down between entry and the back start: the 3.1 back runs, backIsQwen is false, the late line names the real back, no TypeError', async () => {
        openBreaker();
        cons.lines.length = 0;
        setTimeout(() => { srv.state = 'down'; }, 1000);   // after the entry (t = 0), before the back starts (the trigger)
        const { chunks, error } = await answer([{ delay: 20000, chunks: ['Very slow front.'] }, { delay: 300, chunks: ['The 3.1 back answered.'] }]);
        expect(error).toBeNull();
        expect(has(/verbal hedge: front=gemini-3\.5-flash-lite back=qwen-local trigger=\d+ms$/)).toBe(true);   // the entry was before the flip
        expect(has(/verbal hedge: back declined late reason=llama-down back=gemini-3\.1-flash-lite$/)).toBe(true);
        expect(has(/qwen leg: skipped reason=llama-down want=breaker-back$/)).toBe(true);
        expect(spoken(chunks)).toBe('The 3.1 back answered.');
        expect(named(chunks).at(-1)).toBe('gemini-3.1-flash-lite (hedge)');
        expect(sdkModels()).toEqual([GEMINI_FLASH_FALLBACK_MODEL, GEMINI_FLASH_MODEL]);
        expect(has(/qwen-back-dead/)).toBe(false);   // backIsQwen is false: the "qwen back died" branch must not fire
        expect(llamaCalls()).toHaveLength(0);
        expect(has(/TypeError/)).toBe(false);
    });
});


describe('q4-default T7: the gate follows the backend chosen for the meeting', () => {
    it('backend ollama: the gate passes whatever llama says (a down server does not decline); the leg is the OLLAMA leg and names the ollama model', async () => {
        delete process.env.NATIVELY_LOCAL_LLAMA;   // the shipped default
        setBackupForTest('ollama');
        srv.state = 'down';
        await answer(['stall', 'stall']);
        expect(has(/qwen leg: start reason=stall round=first model=qwen3\.8-27b:ud-q3_k_xl at 10000ms$/)).toBe(true);
        expect(ollamaCalls().some((f) => f.url.endsWith('/api/chat'))).toBe(true);
        expect(llamaCalls()).toHaveLength(0);
    });
    it('backend none: `skipped reason=backup-none`, no request to either server', async () => {
        setBackupForTest('none');
        await answer(['stall', 'stall']);
        expect(has(/qwen leg: skipped reason=backup-none want=stall$/)).toBe(true);
        expect(llamaCalls()).toHaveLength(0);
        expect(ollamaCalls()).toHaveLength(0);
    });
    it.each(['down', 'loading'])('backend llama + state %s: `skipped reason=llama-%s`', async (st) => {
        setBackupForTest('llama');
        srv.state = st;
        await answer(['stall', 'stall']);
        expect(has(new RegExp(`qwen leg: skipped reason=llama-${st} want=stall$`))).toBe(true);
        expect(llamaCalls()).toHaveLength(0);
    });
    it('T7b: meeting A ended with "ollama", meeting B starts and is still loading -> a leg during B\'s load is `llama-loading`, never an Ollama load beside llama', async () => {
        setBackupForTest('ollama');   // what meeting A left behind
        srv.state = 'loading';
        void qwenMeetingStart(process.env);   // B: startLlama never settles
        await answer(['stall', 'stall']);
        expect(has(/qwen leg: skipped reason=llama-loading want=stall$/)).toBe(true);
        expect(ollamaCalls()).toHaveLength(0);
        expect(llamaCalls()).toHaveLength(0);
    });
});

describe('q4-default T9: the default (flag unset), no meeting', () => {
    it('the hedge gate says llama-off, and the flag itself is ON for the shipped env (fails without C1)', async () => {
        delete process.env.NATIVELY_LOCAL_LLAMA;
        expect(localLlamaEnabled({ NATIVELY_QWEN_FALLBACK: '1' })).toBe(true);
        srv.state = 'off';
        await answer(['stall', 'stall']);
        expect(has(/qwen leg: skipped reason=llama-off want=stall$/)).toBe(true);
        expect(llamaCalls()).toHaveLength(0);
        expect(ollamaCalls()).toHaveLength(0);
    });
});
