import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { createHash } from 'crypto';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: {
        isEncryptionAvailable: () => false,
        encryptString: (s: string) => Buffer.from(s),
        decryptString: (b: Buffer) => b.toString(),
    },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));

/** The Gemini side: the front answers at once (the hedge's back leg never starts). */
const generateContentStream = vi.fn(async () => {
    async function* stream() { yield { text: () => 'Key every message ' }; yield { text: () => 'by document id.' }; }
    return stream();
});
vi.mock('@google/genai', () => ({
    GoogleGenAI: vi.fn().mockImplementation(() => ({ models: { generateContentStream } })),
}));

/**
 * The Anthropic side. `shadow` says what the next messages.stream() does:
 * 'ok' streams `events`; 'reject' rejects mid-stream; 'throw' throws synchronously; 'hang' never
 * resolves (but, like the real SDK, rejects when its abort signal fires).
 */
type Ev = Record<string, unknown>;
let shadow: 'ok' | 'reject' | 'throw' | 'hang' = 'ok';
let events: Ev[] = [];
let gate: Promise<void> | null = null;
const streamCalls: Array<{ params: any; opts: any }> = [];
const ctorCalls: any[] = [];
const textEvents = (): Ev[] => [
    { type: 'message_start', message: { usage: { input_tokens: 700, output_tokens: 1, cache_read_input_tokens: 650, cache_creation_input_tokens: 12 } } },
    { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hmm, let me think' } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Use ' } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'idempotency keys.' } },
    { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 42 } },
];
vi.mock('@anthropic-ai/sdk', () => ({
    default: vi.fn().mockImplementation((opts: unknown) => {
        ctorCalls.push(opts);
        return {
            messages: {
                stream: (params: unknown, o: { signal?: AbortSignal } | undefined) => {
                    streamCalls.push({ params, opts: o });
                    if (shadow === 'throw') throw new Error('sync boom');
                    return {
                        async *[Symbol.asyncIterator]() {
                            if (shadow === 'hang') {
                                await new Promise<never>((_r, reject) => {
                                    o?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })), { once: true });
                                });
                            }
                            if (gate) await gate;
                            if (shadow === 'reject') throw new Error('async boom');
                            for (const e of events) {
                                if ((e as any).__sleep) { await new Promise((r) => setTimeout(r, (e as any).__sleep)); continue; }
                                yield e;
                            }
                        },
                    };
                },
            },
        };
    }),
}));

import { LLMHelper } from './LLMHelper';
import { VERBAL_WHAT_TO_ANSWER_PROMPT } from './llm/prompts';
import { VERBAL_HEDGE_ENV } from './llm/verbalHedge';

const SHADOW_ENV = 'NATIVELY_HAIKU_SHADOW';
const USER_MESSAGE = 'how do you make ingestion idempotent';

async function drain(gen: AsyncGenerator<string, void, unknown>) {
    const chunks: string[] = [];
    for await (const chunk of gen) chunks.push(chunk);
    return chunks;
}
/** The two strings the Gemini legs were given (streamChat decorates what it is handed; the shadow must get exactly these). */
const geminiStrings = () => {
    const a = (generateContentStream.mock.calls[0] as any[])[0];
    return { system: a.config.systemInstruction as string, user: a.contents[0].parts[0].text as string };
};
const technical = (helper: LLMHelper, images?: string[]) =>
    helper.streamChat(USER_MESSAGE, images, undefined, VERBAL_WHAT_TO_ANSWER_PROMPT, false, 'gemini-3.1-flash-lite');
/** Appends are async now (fs.promises.appendFile): every one the code started is in `writes`; settle awaits them. */
const writes: Promise<unknown>[] = [];
const settle = async () => {
    for (let i = 0; i < 5; i++) await vi.advanceTimersByTimeAsync(10);
    await Promise.all(writes.splice(0));
};

describe('the haiku shadow leg beside the verbal hedge', () => {
    const saved = { hedge: process.env[VERBAL_HEDGE_ENV], shadow: process.env[SHADOW_ENV], claude: process.env.CLAUDE_API_KEY, type: (process as any).type };
    let dir: string;
    let logs: ReturnType<typeof vi.spyOn>, cwdSpy: ReturnType<typeof vi.spyOn>, warnSpy: ReturnType<typeof vi.spyOn>, appendSpy: ReturnType<typeof vi.spyOn>;
    const record = () => {
        const f = path.join(dir, 'haiku-shadow.jsonl');
        return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
    };
    const mkHelper = () => new LLMHelper('fake-gemini-key', false, undefined, undefined, undefined, undefined, 'sk-fake-claude');

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });   // real setImmediate: the unhandled-rejection check needs a true macrotask
        generateContentStream.mockClear();
        streamCalls.length = 0; ctorCalls.length = 0;
        shadow = 'ok'; events = textEvents(); gate = null;
        process.env[VERBAL_HEDGE_ENV] = '1';
        process.env[SHADOW_ENV] = '1';
        delete process.env.CLAUDE_API_KEY;   // a shell-exported key must not leak into any test; tests that need one set it
        (process as any).type = 'browser';   // the main-process guard of verbal-diag.log
        dir = fs.mkdtempSync(path.join(os.tmpdir(), 'haiku-shadow-'));
        cwdSpy = vi.spyOn(process, 'cwd').mockReturnValue(dir);
        logs = vi.spyOn(console, 'log').mockImplementation(() => {});
        warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
        writes.length = 0;
        const realAppend = fs.promises.appendFile.bind(fs.promises);
        appendSpy = vi.spyOn(fs.promises, 'appendFile').mockImplementation(((...a: Parameters<typeof realAppend>) => {
            const p = realAppend(...a); writes.push(p.catch(() => {})); return p;
        }) as any);
    });
    afterEach(() => {
        vi.useRealTimers();
        logs.mockRestore(); cwdSpy.mockRestore(); warnSpy.mockRestore(); appendSpy.mockRestore();   // not restoreAllMocks: it would wipe the module mocks' implementations
        if (saved.hedge === undefined) delete process.env[VERBAL_HEDGE_ENV]; else process.env[VERBAL_HEDGE_ENV] = saved.hedge;
        if (saved.shadow === undefined) delete process.env[SHADOW_ENV]; else process.env[SHADOW_ENV] = saved.shadow;
        if (saved.claude === undefined) delete process.env.CLAUDE_API_KEY; else process.env.CLAUDE_API_KEY = saved.claude;
        (process as any).type = saved.type;
        fs.rmSync(dir, { recursive: true, force: true });
    });

    it('flag off (unset, "0", anything but "1"): the Anthropic client is never built or called', async () => {
        for (const v of [undefined, '0', 'true']) {
            if (v === undefined) delete process.env[SHADOW_ENV]; else process.env[SHADOW_ENV] = v;
            const helper = mkHelper();
            ctorCalls.length = 0;
            await drain(technical(helper));
            await settle();
            expect(ctorCalls).toHaveLength(0);
            expect(streamCalls).toHaveLength(0);
        }
        expect(record()).toEqual([]);
    });

    it('flag on: one stream call with the exact request shape, on its own pinned client', async () => {
        const helper = mkHelper();
        ctorCalls.length = 0;
        await drain(technical(helper));
        await settle();
        // maxRetries 0: an SDK retry would show up as a slow ttft with no error; authToken null: ANTHROPIC_AUTH_TOKEN in the environment must not leak in.
        expect(ctorCalls).toEqual([{ apiKey: 'sk-fake-claude', baseURL: 'https://api.anthropic.com', maxRetries: 0, authToken: null }]);
        expect(streamCalls).toHaveLength(1);
        const p = streamCalls[0].params;
        const g = geminiStrings();
        expect(g.user).toContain(USER_MESSAGE);
        expect(p.system).toEqual([{ type: 'text', text: g.system, cache_control: { type: 'ephemeral' } }]);
        expect(p.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: g.user }] }]);
        expect(p.model).toBe('claude-haiku-5-5');
        expect(p.max_tokens).toBe(8000);
        expect(p.thinking).toEqual({ type: 'adaptive' });
        expect(p.output_config).toEqual({ effort: 'medium' });
        for (const k of ['temperature', 'top_p', 'top_k']) expect(k in p).toBe(false);
        expect(streamCalls[0].opts.signal).toBeInstanceOf(AbortSignal);
    });

    it('no Claude key: one "no key" line, no client, the hedge untouched', async () => {
        const helper = new LLMHelper('fake-gemini-key');
        ctorCalls.length = 0;
        const out = await drain(technical(helper));
        await settle();
        expect(out.join('')).toContain('by document id.');
        expect(ctorCalls).toHaveLength(0);
        expect(streamCalls).toHaveLength(0);
        expect(logs.mock.calls.filter((c) => String(c[0]).includes('haiku shadow: no key'))).toHaveLength(1);
    });

    describe('the Claude key fallback (Ollama mode holds no stored key)', () => {
        const FAKE = 'test-key-not-real';
        const noKeyLines = () => logs.mock.calls.filter((c) => String(c[0]).includes('haiku shadow: no key'));

        it('no stored key + CLAUDE_API_KEY in the env: the client gets the env key (trimmed), no "no key" line', async () => {
            process.env.CLAUDE_API_KEY = '  ' + FAKE + '  ';
            const helper = new LLMHelper('fake-gemini-key');
            ctorCalls.length = 0;
            await drain(technical(helper));
            await settle();
            expect(ctorCalls).toHaveLength(1);
            expect(ctorCalls[0].apiKey).toBe(FAKE);
            expect(streamCalls).toHaveLength(1);
            expect(noKeyLines()).toHaveLength(0);
        });

        it('a stored key wins over the env key', async () => {
            process.env.CLAUDE_API_KEY = FAKE;
            const helper = mkHelper();
            ctorCalls.length = 0;
            await drain(technical(helper));
            await settle();
            expect(ctorCalls).toHaveLength(1);
            expect(ctorCalls[0].apiKey).toBe('sk-fake-claude');
        });

        it('env key missing, empty or whitespace: the "no key" line, no client', async () => {
            for (const v of [undefined, '', '   ']) {
                if (v === undefined) delete process.env.CLAUDE_API_KEY; else process.env.CLAUDE_API_KEY = v;
                logs.mockClear();
                const helper = new LLMHelper('fake-gemini-key');
                ctorCalls.length = 0; streamCalls.length = 0; generateContentStream.mockClear();
                await drain(technical(helper));
                await settle();
                expect(ctorCalls).toHaveLength(0);
                expect(streamCalls).toHaveLength(0);
                expect(noKeyLines()).toHaveLength(1);
            }
        });

        it('the key never appears in a record or a logged line (success path; the error half is not a redaction proof: the mock error never contains the key)', async () => {
            process.env.CLAUDE_API_KEY = FAKE;
            await drain(technical(new LLMHelper('fake-gemini-key')));
            await settle();
            expect(record()).toHaveLength(1);
            expect(JSON.stringify(record())).not.toContain(FAKE);
            const lines = () => [...logs.mock.calls, ...warnSpy.mock.calls].map((c) => c.map(String).join(' ')).join('\n');
            expect(lines()).not.toContain(FAKE);
            shadow = 'reject';
            await drain(technical(new LLMHelper('fake-gemini-key')));
            await settle();
            expect(record()).toHaveLength(2);
            expect(JSON.stringify(record())).not.toContain(FAKE);
            expect(lines()).not.toContain(FAKE);
        });
    });

    it('screenshot turns: no request, no image work of the shadow\'s own; one skip record and one console line', async () => {
        const img = path.join(dir, 'shot.png');
        fs.writeFileSync(img, Buffer.from('not-really-a-png'));
        const prep = vi.spyOn(LLMHelper.prototype as any, 'processImageForVision');
        try {
            const helper = mkHelper();
            ctorCalls.length = 0;
            await drain(technical(helper, [img]));
            await settle();
            expect(prep).toHaveBeenCalledTimes(1);   // the front Gemini leg's own, nothing more
        } finally { prep.mockRestore(); }
        expect(ctorCalls).toHaveLength(0);
        expect(streamCalls).toHaveLength(0);
        const g = geminiStrings();
        const recs = record();
        expect(recs).toHaveLength(1);
        expect(Object.keys(recs[0]).sort()).toEqual(['hedgeFront', 'promptSha', 'skipped', 'startedAt']);
        expect(recs[0].skipped).toBe('images');
        expect(recs[0].hedgeFront).toBe('gemini-3.5-flash-lite');
        expect(recs[0].promptSha).toBe(createHash('sha256').update(g.system + '\u0000' + g.user).digest('hex').slice(0, 12));
        expect(logs.mock.calls.filter((c) => String(c[0]) === '[LLMHelper] haiku shadow: skipped (images)')).toHaveLength(1);
    });

    it('the main-process guard: from a renderer-type process no file is written', async () => {
        (process as any).type = 'renderer';
        await drain(technical(mkHelper()));
        await settle();
        expect(streamCalls).toHaveLength(1);   // it still ran
        expect(fs.existsSync(path.join(dir, 'haiku-shadow.jsonl'))).toBe(false);
    });

    it('timer cleanup: after a finished shadow no timer is left and its signal is never aborted', async () => {
        await drain(technical(mkHelper()));
        await settle();
        expect(record()).toHaveLength(1);
        expect(vi.getTimerCount()).toBe(0);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(streamCalls[0].opts.signal.aborted).toBe(false);
    });

    describe('the hedge is unchanged whatever the shadow does', () => {
        const winnerLog = () => logs.mock.calls.map((c) => String(c[0])).filter((l) => l.includes('verbal hedge:'));
        const baseline = async () => {
            delete process.env[SHADOW_ENV];
            const out = await drain(technical(mkHelper()));
            const lines = winnerLog().map((l) => l.replace(/at \d+ms/, 'at Nms'));
            logs.mockClear(); generateContentStream.mockClear();
            process.env[SHADOW_ENV] = '1';
            return { out, lines };
        };

        for (const mode of ['reject', 'throw', 'hang'] as const) {
            it(`shadow ${mode}: same chunks, same winner log, no unhandled rejection`, async () => {
                const base = await baseline();
                const unhandled: unknown[] = [];
                const onUnhandled = (e: unknown) => unhandled.push(e);
                process.on('unhandledRejection', onUnhandled);
                try {
                    shadow = mode;
                    const out = await drain(technical(mkHelper()));
                    await settle();
                    expect(out).toEqual(base.out);
                    expect(winnerLog().map((l) => l.replace(/at \d+ms/, 'at Nms'))).toEqual(base.lines);
                    if (mode === 'hang') {
                        expect(record()).toEqual([]);
                        await vi.advanceTimersByTimeAsync(60_000);   // its own 60 s abort timer
                    }
                    await settle();
                    const r = record();
                    expect(r).toHaveLength(1);
                    expect(r[0].error).toMatch(mode === 'throw' ? /sync boom/ : mode === 'reject' ? /async boom/ : /aborted/);
                    expect(logs.mock.calls.some((c) => String(c[0]).includes('haiku shadow: failed:'))).toBe(true);
                    await new Promise((r) => setImmediate(r));
                    expect(unhandled).toEqual([]);
                } finally {
                    process.off('unhandledRejection', onUnhandled);
                }
            });
        }

        it('a slow shadow does not delay the hedge: the whole hedge ends while the shadow is still gated', async () => {
            let open!: () => void;
            gate = new Promise<void>((r) => { open = r; });
            const out = await drain(technical(mkHelper()));
            expect(out.join('')).toContain('by document id.');
            expect(record()).toEqual([]);
            open();
            await settle();
            expect(record()).toHaveLength(1);
        });
    });

    it('the consumer stopping the hedge early does NOT abort the shadow: it completes and records', async () => {
        let open!: () => void;
        gate = new Promise<void>((r) => { open = r; });
        const gen = technical(mkHelper());
        const first = await gen.next();
        expect(first.done).toBe(false);
        await gen.return(undefined);   // a superseding question
        await settle();
        expect(streamCalls[0].opts.signal.aborted).toBe(false);
        open();
        await settle();
        expect(streamCalls[0].opts.signal.aborted).toBe(false);
        const r = record();
        expect(r).toHaveLength(1);
        expect(r[0].text).toBe('Use idempotency keys.');
        expect(r[0].error).toBeUndefined();
    });

    it('the record: every field, ttft on the first TEXT delta (thinking first does not set it)', async () => {
        const helper = mkHelper();
        // 'ok' events put a thinking delta first; stamp the clock across the events.
        const gateOpen = new Promise<void>((r) => setTimeout(r, 1500));
        gate = gateOpen;
        const startedBefore = Date.now();
        await drain(technical(helper));
        await settle();
        await vi.advanceTimersByTimeAsync(1500);
        await settle();
        const [r] = record();
        expect(Object.keys(r).sort()).toEqual([
            'cacheReadTokens', 'cacheWriteTokens', 'hedgeFront', 'inputTokens', 'outputTokens', 'promptSha',
            'startedAt', 'stopReason', 'text', 'thinkingChars', 'totalMs', 'ttftMs',
        ]);
        expect(new Date(r.startedAt).getTime()).toBeGreaterThanOrEqual(startedBefore);
        expect(r.hedgeFront).toBe('gemini-3.5-flash-lite');
        expect(r.promptSha).toBe(createHash('sha256').update(geminiStrings().system + '\u0000' + geminiStrings().user).digest('hex').slice(0, 12));
        expect(r.text).toBe('Use idempotency keys.');
        expect(r.thinkingChars).toBe('hmm, let me think'.length);
        expect(r.stopReason).toBe('end_turn');
        expect(r.inputTokens).toBe(700);
        expect(r.outputTokens).toBe(42);
        expect(r.cacheReadTokens).toBe(650);
        expect(r.cacheWriteTokens).toBe(12);
        expect(r.ttftMs).toBeGreaterThanOrEqual(1500);
        expect(r.totalMs).toBeGreaterThanOrEqual(r.ttftMs);
        expect(logs.mock.calls.some((c) => /\[LLMHelper\] haiku shadow: ttft=\d+ total=\d+ cacheRead=650 out=42/.test(String(c[0])))).toBe(true);
    });

    it('ttft is not set by a thinking delta: thinking at once, text only 3 s later', async () => {
        events = [
            { type: 'message_start', message: { usage: { input_tokens: 5, output_tokens: 1 } } },
            { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'x' } },
            { type: 'content_block_delta', delta: { type: 'text_delta', text: 'late' } },
            { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 2 } },
        ];
        // Delay between the thinking and the text delta, not before the stream.
        const real = events.slice();
        events = [real[0], real[1], { __sleep: 3000 }, real[2], real[3]];
        await drain(technical(mkHelper()));
        await vi.advanceTimersByTimeAsync(3500);
        await settle();
        const [r] = record();
        expect(r.ttftMs).toBeGreaterThanOrEqual(3000);
        expect(r.cacheReadTokens).toBe(0);
    });

    it('no shadow text is ever yielded by the hedge generator', async () => {
        const out = await drain(technical(mkHelper()));
        await settle();
        const all = out.join('');
        expect(all).not.toContain('idempotency keys');
        expect(all).not.toContain('hmm');
        expect(out.filter((c) => !c.startsWith('__model_source:'))).toEqual(['Key every message ', 'by document id.']);
    });
});
