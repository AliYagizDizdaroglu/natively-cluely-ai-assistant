// 27 Dec 2026: the local Qwen4 in the screenshot chain (3.5-lite, 3.1-lite, Qwen4, Gemma). No model, server or card: fakes only.
// The real llamaChatStream runs against a stubbed fetch; only the server's state is faked. Synthetic text only.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
const generateContentStream = vi.fn();
vi.mock('@google/genai', () => ({
    GoogleGenAI: vi.fn().mockImplementation(() => ({ models: { generateContentStream, generateContent: vi.fn(async () => ({ text: () => 'ok' })) } })),
}));
const srv = vi.hoisted(() => ({ state: 'ready', sees: true }));
vi.mock('./llm/llamaServer', async (orig) => ({
    ...(await orig<typeof import('./llm/llamaServer')>()),
    llamaState: () => srv.state,
    llamaSeesImages: () => srv.sees,
    checkLlamaFrozen: vi.fn(async () => undefined),
}));

import { LLMHelper, SCREENSHOT_CHAIN_MODEL, QWEN_SCREENSHOT_START_MS } from './LLMHelper';
import { llamaChatStream } from './llm/llamaLocal';
import { checkLlamaFrozen } from './llm/llamaServer';

const FRONT = 'gemini-3.5-flash-lite', MID = 'gemini-3.1-flash-lite', LAST = 'gemma-4-31b-it', QWEN = 'qwen-local';
const enc = new TextEncoder();
const data = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
const delta = (content: string) => data({ choices: [{ index: 0, delta: { content } }] });

// The fake llama-server: /tokenize answers `tokens`; /v1/chat/completions gives a body the test pushes into (or `auto` answers at once).
let tokens: number, chats: Array<{ body: any; signal: AbortSignal; push: (s: string) => void; end: () => void }>, tokenized: string[];
let auto: 'ok' | 'error' | 'manual';
const fakeFetch = vi.fn(async (url: string, init: RequestInit) => {
    const signal = init.signal as AbortSignal;
    const body = JSON.parse(String(init.body));
    if (url.endsWith('/tokenize')) { tokenized.push(body.content); return new Response(JSON.stringify({ tokens: new Array(tokens).fill(1) })); }
    if (signal.aborted) throw new Error('The operation was aborted');
    let c!: ReadableStreamDefaultController<Uint8Array>;
    const stream = new ReadableStream<Uint8Array>({ start(x) { c = x; signal.addEventListener('abort', () => { try { x.error(new Error('The operation was aborted')); } catch { /* closed */ } }, { once: true }); } });
    const chat = { body, signal, push: (s: string) => c.enqueue(enc.encode(s)), end: () => c.close() };
    chats.push(chat);
    if (auto === 'error') return new Response('boom', { status: 500 });
    if (auto === 'ok') { chat.push(delta('qwen-')); chat.push(delta('answer')); chat.end(); }
    return new Response(stream, { status: 200 });
});

// Google: per model 'ok' | 'error' | 'hang'.
let signals: Record<string, AbortSignal>;
function google(b: Partial<Record<string, 'error' | 'hang' | 'ok'>>) {
    generateContentStream.mockImplementation(async (p: any) => {
        signals[p.model] = p.config.abortSignal;
        const how = b[p.model] ?? 'ok';
        if (how === 'error') throw new Error('{"error":{"code":400,"status":"INVALID_ARGUMENT"}}');
        if (how === 'hang') return (async function* () { await new Promise<never>((_, rej) => p.config.abortSignal.addEventListener('abort', () => rej(new Error('aborted')), { once: true })); })();
        return (async function* () { yield { text: () => `${p.model}-answer` }; })();
    });
}
const asked = () => generateContentStream.mock.calls.map((c) => c[0].model);

let dir: string, img: string, logs: string[];
let spies: Array<{ mockRestore(): void }>;
const ENV = ['NATIVELY_LOCAL_LLAMA', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_QWEN_SCREENSHOT'] as const;
let saved: Array<string | undefined>;
beforeEach(async () => {
    saved = ENV.map((k) => process.env[k]);
    process.env.NATIVELY_LOCAL_LLAMA = '1';
    process.env.NATIVELY_QWEN_FALLBACK = '1';
    delete process.env.NATIVELY_QWEN_SCREENSHOT;
    srv.state = 'ready'; srv.sees = true;
    tokens = 100; chats = []; tokenized = []; auto = 'ok'; signals = {};
    generateContentStream.mockReset(); fakeFetch.mockClear();
    vi.stubGlobal('fetch', fakeFetch);
    logs = [];
    spies = (['log', 'warn'] as const).map((m) => vi.spyOn(console, m).mockImplementation((...a) => { logs.push(a.join(' ')); }));
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'shotq-'));
    img = path.join(dir, 's.png');
    await sharp({ create: { width: 1280, height: 720, channels: 3, background: '#000' } }).png().toFile(img);
});
afterEach(() => {
    ENV.forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; });
    vi.useRealTimers(); vi.unstubAllGlobals();
    for (const s of spies) s.mockRestore();   // not restoreAllMocks: it would wipe the Google fake
    fs.rmSync(dir, { recursive: true, force: true });
});

const QUESTION = 'SECRET-QUESTION what is on screen';
const run = (signal?: AbortSignal, images = [img]) => new LLMHelper('fake-gemini-key').streamChat(QUESTION, images, undefined, undefined, false, SCREENSHOT_CHAIN_MODEL, undefined, signal);
async function drain(gen: AsyncGenerator<string>, out: string[] = []) { for await (const c of gen) out.push(c); return out; }
// Date and setImmediate are never faked here: the picture preparation is real I/O, so wait by the clock, not by a count of ticks.
const until = async (cond: () => boolean) => { const end = Date.now() + 3000; while (!cond() && Date.now() < end) await new Promise((r) => setImmediate(r)); expect(cond()).toBe(true); };
const qlines = () => logs.filter((l) => l.includes('screenshot qwen:')).map((l) => l.replace(/^.*screenshot qwen: /, '').replace(/\d+ms/g, 'Nms'));
const fake = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
const label = (m: string) => `__model_source:${m}__`;

describe('order: 3.5-lite, 3.1-lite, Qwen4, Gemma', () => {
    it('both Flash Lites fail: Qwen4 answers with the picture, is named, and Gemma is not asked', async () => {
        google({ [FRONT]: 'error', [MID]: 'error' });
        const out = await drain(run());
        expect(out).toEqual([label(QWEN), 'qwen-', 'answer']);
        expect(asked()).toEqual([FRONT, MID]);
        const [sys, user] = chats[0].body.messages;
        expect(sys.role).toBe('system');
        expect(user.content[0]).toEqual({ type: 'text', text: QUESTION });
        expect(user.content[1].image_url.url).toMatch(/^data:image\/jpeg;base64,/);
        expect(tokenized[0]).toContain(QUESTION);
        expect(tokenized[0]).toContain(sys.content);
        expect(qlines()).toEqual(['start reason=both-failed images=1 promptTok=100 imageTok=920 at Nms', 'won at Nms google=failed']);
        expect(logs.join('\n')).not.toContain('SECRET-QUESTION');
        expect(logs.join('\n')).not.toContain('qwen-answer');
    });

    it('Flash Lite answers in time: no Qwen4 request at all, and no line about it', async () => {
        google({});
        expect(await drain(run())).toEqual([label(FRONT), `${FRONT}-answer`]);
        expect(fakeFetch).not.toHaveBeenCalled();
        expect(qlines()).toEqual([]);
    });

    it('no first word 8 s after the question: Qwen4 starts beside 3.5-lite, wins, and Google is aborted', async () => {
        expect(QWEN_SCREENSHOT_START_MS).toBe(8000);
        fake();
        google({ [FRONT]: 'hang' });
        const p = drain(run());
        await until(() => asked().length === 1);
        await vi.advanceTimersByTimeAsync(7_999);
        expect(fakeFetch).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(await p).toEqual([label(QWEN), 'qwen-', 'answer']);
        expect(signals[FRONT].aborted).toBe(true);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(asked()).toEqual([FRONT]);   // 3.1-lite is never started after the win
        expect(qlines()).toEqual(['start reason=no-first-word images=1 promptTok=100 imageTok=920 at Nms', 'won at Nms google=aborted']);
    });

    it('a Flash Lite that answers first wins: the Qwen4 request is aborted and nothing of it is shown', async () => {
        fake();
        auto = 'manual';
        let release!: () => void;
        generateContentStream.mockImplementation(async (p: any) => (async function* () { await new Promise<void>((r) => { release = r; }); yield { text: () => `${p.model}-answer` }; })());
        const p = drain(run());
        await until(() => asked().length === 1);
        await vi.advanceTimersByTimeAsync(8_000);
        await until(() => chats.length === 1);
        release();
        expect(await p).toEqual([label(FRONT), `${FRONT}-answer`]);
        expect(chats[0].signal.aborted).toBe(true);
        expect(qlines()).toEqual(['start reason=no-first-word images=1 promptTok=100 imageTok=920 at Nms', 'aborted reason=lost to=gemini-3.5-flash-lite']);
    });

    it('an answer on screen is never replaced: after Qwen4 has written, a late Flash word changes nothing', async () => {
        fake();
        google({ [FRONT]: 'hang' });
        auto = 'manual';
        const out: string[] = [];
        const p = drain(run(), out);
        await until(() => asked().length === 1);
        await vi.advanceTimersByTimeAsync(8_000);
        await until(() => chats.length === 1);
        chats[0].push(delta('one '));
        await until(() => out.length === 2);
        await vi.advanceTimersByTimeAsync(3_000);
        chats[0].push(delta('two')); chats[0].end();
        await p;
        expect(out).toEqual([label(QWEN), 'one ', 'two']);
        expect(asked()).toEqual([FRONT]);
    });

    it('Qwen4 fails while 3.5-lite is still pending: the chain goes on as today', async () => {
        fake();
        google({ [FRONT]: 'hang' });
        auto = 'error';
        const p = drain(run());
        await until(() => asked().length === 1);
        await vi.advanceTimersByTimeAsync(8_000);
        await until(() => qlines().some((l) => l.startsWith('failed')));
        await vi.advanceTimersByTimeAsync(7_000);   // 3.5-lite's 15 s clock
        expect(await p).toEqual([label(MID), `${MID}-answer`]);
        expect(asked()).toEqual([FRONT, MID]);
        expect(chats).toHaveLength(1);
    });

    it('everything Google fails and Qwen4 fails: Gemma, once', async () => {
        google({ [FRONT]: 'error', [MID]: 'error' });
        auto = 'error';
        expect((await drain(run())).join('')).toContain(`${LAST}-answer`);
        expect(asked()).toEqual([FRONT, MID, LAST]);
        expect(chats).toHaveLength(1);
        expect(qlines()[1]).toBe('failed: HTTP 500');
    });
});

describe('when Qwen4 cannot: as today, with one line saying why', () => {
    const cases: Array<[string, () => void, string]> = [
        ['server not ready', () => { srv.state = 'loading'; }, 'llama-loading'],
        ['server without the reader', () => { srv.sees = false; }, 'no-reader'],
        ['local llama off', () => { process.env.NATIVELY_LOCAL_LLAMA = '0'; }, 'backup-ollama'],
        ['prompt too long', () => { tokens = 6200; }, 'prompt-too-long total=7120 imageTok=920 limit=7104'],
    ];
    for (const [name, arrange, reason] of cases) {
        it(name, async () => {
            arrange();
            google({ [FRONT]: 'error', [MID]: 'error' });
            expect((await drain(run())).join('')).toContain(`${LAST}-answer`);
            expect(asked()).toEqual([FRONT, MID, LAST]);
            expect(chats).toEqual([]);
            expect(qlines()).toEqual([`skipped reason=${reason}`]);
        });
    }

    it('the largest prompt that fits is sent whole', async () => {
        tokens = 6184;   // 6184 + 920 = 7104 = 8192 - 1024 - 64
        google({ [FRONT]: 'error', [MID]: 'error' });
        expect((await drain(run()))[0]).toBe(label(QWEN));
    });

    it('busy with a spoken answer', async () => {
        auto = 'manual';
        const spoken = llamaChatStream({ systemInstruction: 's', userMessage: 'u' });
        const first = spoken.next();
        await until(() => chats.length === 1);
        google({ [FRONT]: 'error', [MID]: 'error' });
        expect((await drain(run())).join('')).toContain(`${LAST}-answer`);
        expect(chats).toHaveLength(1);
        expect(chats[0].signal.aborted).toBe(false);
        expect(qlines()).toEqual(['skipped reason=busy-spoken']);
        chats[0].push(delta('s')); chats[0].end();
        await first; await spoken.next();
    });

    it('a spoken answer arrives before the screenshot\'s first word: Qwen4 is given up and Gemma answers', async () => {
        google({ [FRONT]: 'error', [MID]: 'error' });
        auto = 'manual';
        const p = drain(run());
        await until(() => chats.length === 1);
        const spoken = llamaChatStream({ systemInstruction: 's', userMessage: 'u' });
        const first = spoken.next();
        expect(chats[0].signal.aborted).toBe(true);
        expect((await p).join('')).toContain(`${LAST}-answer`);
        expect(qlines().slice(1)).toEqual(['aborted reason=spoken-answer']);
        await until(() => chats.length === 2);
        chats[1].push(delta('s')); chats[1].end();
        await first; await spoken.next();
    });

    it('a screen answer already on screen is cut only after 8 s: the text stays and the last line says cut short', async () => {
        google({ [FRONT]: 'error', [MID]: 'error' });
        auto = 'manual';
        const out: string[] = [];
        const p = drain(run(), out);
        await until(() => chats.length === 1);
        chats[0].push(delta('one'));
        await until(() => out.length === 2);
        fake();
        const spoken = llamaChatStream({ systemInstruction: 's', userMessage: 'u' });
        const first = spoken.next();
        await vi.advanceTimersByTimeAsync(7_999);
        expect(chats[0].signal.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await p;   // ends normally: no error reaches the screen's "failed" line
        expect(out).toEqual([label(QWEN), 'one', '\n\n[Cut short: the local model was needed for a spoken question]']);
        expect(asked()).toEqual([FRONT, MID]);
        expect(qlines().slice(2)).toEqual(['aborted reason=spoken-answer']);
        await until(() => chats.length === 2);
        chats[1].push(delta('s')); chats[1].end();
        await first; await spoken.next();
    });
});

describe('declined at 8 s: asked once more when both Flash Lites have failed', () => {
    it('not ready at 8 s, ready when Flash has failed: Qwen4 answers', async () => {
        fake();
        srv.state = 'loading';
        google({ [FRONT]: 'hang', [MID]: 'error' });
        const p = drain(run());
        await until(() => asked().length === 1);
        await vi.advanceTimersByTimeAsync(8_000);
        await until(() => qlines().length === 1);
        srv.state = 'ready';
        await vi.advanceTimersByTimeAsync(7_000);
        expect((await p)[0]).toBe(label(QWEN));
        expect(asked()).toEqual([FRONT, MID]);
        expect(chats).toHaveLength(1);
        expect(qlines().slice(0, 2)).toEqual(['skipped reason=llama-loading', 'start reason=both-failed images=1 promptTok=100 imageTok=920 at Nms']);
    });

    it('still not ready: a second skip line, then Gemma', async () => {
        fake();
        srv.state = 'loading';
        google({ [FRONT]: 'hang', [MID]: 'error' });
        const p = drain(run());
        await until(() => asked().length === 1);
        await vi.advanceTimersByTimeAsync(8_000);
        await until(() => qlines().length === 1);
        await vi.advanceTimersByTimeAsync(7_000);
        expect((await p).join('')).toContain(`${LAST}-answer`);
        expect(qlines()).toEqual(['skipped reason=llama-loading', 'skipped reason=llama-loading']);
    });

    it('a request that was sent and failed is not repeated', async () => {
        fake();
        google({ [FRONT]: 'hang', [MID]: 'error' });
        auto = 'error';
        const p = drain(run());
        await until(() => asked().length === 1);
        await vi.advanceTimersByTimeAsync(8_000);
        await until(() => qlines().some((l) => l.startsWith('failed')));
        await vi.advanceTimersByTimeAsync(7_000);
        expect((await p).join('')).toContain(`${LAST}-answer`);
        expect(chats).toHaveLength(1);
    });
});

describe('a server that misbehaves', () => {
    it('no answer to the token count: given up after 3 s, the freeze check asked, Gemma answers', async () => {
        fake();
        google({ [FRONT]: 'error', [MID]: 'error' });
        vi.stubGlobal('fetch', vi.fn((_u: string, init: RequestInit) => new Promise<Response>((_, rej) => init.signal!.addEventListener('abort', () => rej(new Error('aborted')), { once: true }))));
        const p = drain(run());
        await until(() => (fetch as any).mock.calls.length === 1);
        await vi.advanceTimersByTimeAsync(3_000);
        expect((await p).join('')).toContain(`${LAST}-answer`);
        expect(qlines()).toEqual(['failed: no token count in Nms']);
        expect(vi.mocked(checkLlamaFrozen)).toHaveBeenCalledWith('no token count');
    });

    it('a broken line from the server is named without its text', async () => {
        google({ [FRONT]: 'error', [MID]: 'error' });
        auto = 'manual';
        const p = drain(run());
        await until(() => chats.length === 1);
        chats[0].push('data: {"SECRET-ANSWER\n\n');
        expect((await p).join('')).toContain(`${LAST}-answer`);
        expect(qlines()[1]).toBe('failed: malformed server line');
        expect(logs.join('\n')).not.toContain('SECRET-ANSWER');
    });

    it('a Qwen4 that had declined gets no abort line when Flash answers or the question closes', async () => {
        fake();
        srv.state = 'loading';
        google({ [FRONT]: 'hang' });
        const ctl = new AbortController();
        const p = drain(run(ctl.signal));
        await until(() => asked().length === 1);
        await vi.advanceTimersByTimeAsync(8_000);
        await until(() => qlines().length === 1);
        ctl.abort();
        await p;
        expect(qlines()).toEqual(['skipped reason=llama-loading']);
    });
});

describe('close and switch', () => {
    it('a close while Qwen4 is pending aborts it and ends quietly', async () => {
        google({ [FRONT]: 'error', [MID]: 'error' });
        auto = 'manual';
        const ctl = new AbortController();
        const p = drain(run(ctl.signal));
        await until(() => chats.length === 1);
        ctl.abort();
        expect(await p).toEqual([]);
        expect(chats[0].signal.aborted).toBe(true);
        expect(asked()).toEqual([FRONT, MID]);
        expect(qlines().slice(1)).toEqual(['aborted reason=closed']);
    });

    it('a consumer that stops on the label closes the Qwen4 request', async () => {
        google({ [FRONT]: 'error', [MID]: 'error' });
        auto = 'manual';
        const gen = run();
        const first = gen.next();
        await until(() => chats.length === 1);
        chats[0].push(delta('one'));
        expect((await first).value).toBe(label(QWEN));
        await gen.return(undefined);
        await until(() => chats[0].signal.aborted);
    });

    it('NATIVELY_QWEN_SCREENSHOT=0: today exactly — no request to the server, no timer, no line', async () => {
        process.env.NATIVELY_QWEN_SCREENSHOT = '0';
        fake();
        google({ [FRONT]: 'hang', [MID]: 'error' });
        const p = drain(run());
        await until(() => asked().length === 1);
        await vi.advanceTimersByTimeAsync(15_000);
        expect((await p).join('')).toContain(`${LAST}-answer`);
        expect(fakeFetch).not.toHaveBeenCalled();
        expect(qlines()).toEqual([]);
    });
});
