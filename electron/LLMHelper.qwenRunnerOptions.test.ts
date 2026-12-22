import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Same electron + @google/genai shims as LLMHelper.abortOnClose.test.ts.
vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: {
        isEncryptionAvailable: () => false,
        encryptString: (s: string) => Buffer.from(s),
        decryptString: (b: Buffer) => b.toString(),
    },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
vi.mock('@google/genai', () => ({ GoogleGenAI: vi.fn() }));

import { LLMHelper } from './LLMHelper';
import { OPTIONS } from './llm/qwenShadow';
import { qwenFallbackModel, qwenRunnerOptionsFor } from './llm/qwenFallback';

const QWEN = qwenFallbackModel({});
const INKLING = 'hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q3_K_XL';

describe('qwenRunnerOptionsFor (review follow-up A)', () => {
    it('the fallback model gets the legs\' num_ctx and num_batch, derived from OPTIONS', () => {
        expect(qwenRunnerOptionsFor(QWEN, {})).toEqual({ num_ctx: OPTIONS.num_ctx, num_batch: OPTIONS.num_batch });
    });
    it('follows NATIVELY_QWEN_FALLBACK_MODEL; any other model gets nothing', () => {
        expect(qwenRunnerOptionsFor('custom:1', { NATIVELY_QWEN_FALLBACK_MODEL: 'custom:1' })).toEqual({ num_ctx: OPTIONS.num_ctx, num_batch: OPTIONS.num_batch });
        expect(qwenRunnerOptionsFor(QWEN, { NATIVELY_QWEN_FALLBACK_MODEL: 'custom:1' })).toEqual({});
        expect(qwenRunnerOptionsFor('gemma4:e4b', {})).toEqual({});
    });
});

type Call = { url: string; body: any };
let calls: Call[];
let tags: string[];

const tagsResponse = () => ({ ok: true, json: async () => ({ models: tags.map((name) => ({ name })) }) });

beforeEach(() => {
    // The shell's own settings must not change what the code under test reads from process.env.
    vi.stubEnv('NATIVELY_QWEN_FALLBACK', '0');
    vi.stubEnv('NATIVELY_QWEN_FALLBACK_MODEL', '');
    calls = [];
    tags = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: any) => {
        if (String(url).endsWith('/api/tags')) return tagsResponse();
        calls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : undefined });
        return { ok: true, json: async () => ({ response: 'hi' }), text: async () => '' };
    }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const generates = () => calls.filter((c) => c.url.endsWith('/api/generate'));

describe('LLMHelper Ollama requests carry the legs\' runner options (review follow-up A)', () => {
    it('callOllama on the fallback model: num_ctx + num_batch added, sampling unchanged', async () => {
        tags = [QWEN];
        new LLMHelper(undefined, true, QWEN);
        await vi.waitFor(() => expect(generates().length).toBeGreaterThan(0));
        expect(generates()[0].body.options).toEqual({ temperature: 0.7, top_p: 0.9, num_ctx: OPTIONS.num_ctx, num_batch: OPTIONS.num_batch });
    });
    it('callOllama on another model: options stay exactly {temperature, top_p}', async () => {
        tags = ['gemma4:e4b'];
        new LLMHelper(undefined, true, 'gemma4:e4b');
        await vi.waitFor(() => expect(generates().length).toBeGreaterThan(0));
        expect(Object.keys(generates()[0].body.options)).toEqual(['temperature', 'top_p']);
    });
    it('warmUpOllamaModel: fallback model sends the options; another model\'s body is exactly {model, keep_alive}', async () => {
        const h = new LLMHelper(undefined, true, 'gemma4:e4b');
        await vi.waitFor(() => expect(fetch).toHaveBeenCalled());
        calls = [];
        (fetch as any).mockImplementation(async (url: string, init?: any) => {
            if (String(url).endsWith('/api/ps')) return { ok: true, json: async () => ({ models: [{ name: QWEN }, { name: 'other:1' }] }) };
            calls.push({ url: String(url), body: init?.body ? JSON.parse(init.body) : undefined });
            return { ok: true, json: async () => ({}) };
        });
        await h.warmUpOllamaModel(QWEN);
        expect(generates()[0].body).toEqual({ model: QWEN, keep_alive: 300, options: { num_ctx: OPTIONS.num_ctx, num_batch: OPTIONS.num_batch } });
        await h.warmUpOllamaModel('other:1');
        expect(Object.keys(generates()[1].body)).toEqual(['model', 'keep_alive']);
    });
});

describe('start-up "Hello" does not evict Qwen (review follow-up B)', () => {
    it('flag on, configured model missing, Qwen listed second: Hello goes to Qwen with the runner options', async () => {
        vi.stubEnv('NATIVELY_QWEN_FALLBACK', '1');
        tags = [INKLING, QWEN];
        new LLMHelper(undefined, true, 'missing:1');
        await vi.waitFor(() => expect(generates().length).toBeGreaterThan(0));
        expect(generates()[0].body.model).toBe(QWEN);
        expect(generates()[0].body.options).toMatchObject({ num_ctx: OPTIONS.num_ctx, num_batch: OPTIONS.num_batch });
    });
    it('flag off: the first listed model, as today', async () => {
        vi.stubEnv('NATIVELY_QWEN_FALLBACK', '0');
        tags = [INKLING, QWEN];
        new LLMHelper(undefined, true, 'missing:1');
        await vi.waitFor(() => expect(generates().length).toBeGreaterThan(0));
        expect(generates()[0].body.model).toBe(INKLING);
    });
    it('flag on but Qwen not listed: the first listed model, as today', async () => {
        vi.stubEnv('NATIVELY_QWEN_FALLBACK', '1');
        tags = [INKLING, 'gemma4:e4b'];
        new LLMHelper(undefined, true, 'missing:1');
        await vi.waitFor(() => expect(generates().length).toBeGreaterThan(0));
        expect(generates()[0].body.model).toBe(INKLING);
    });
    it('llama-server is the backup (flag unset): the model is still picked, but no Hello loads it beside Qwen4', async () => {
        vi.stubEnv('NATIVELY_QWEN_FALLBACK', '1');
        vi.stubEnv('NATIVELY_LOCAL_LLAMA', '');
        tags = [INKLING, QWEN];
        const h = new LLMHelper(undefined, true, 'missing:1');
        await vi.waitFor(() => expect((h as any).ollamaModel).toBe(QWEN));
        await new Promise((r) => setTimeout(r, 20));   // a Hello would follow the pick at once
        expect(calls).toEqual([]);
    });
    it('catch fallback: Hello fails, the next pick is Qwen with the flag on', async () => {
        vi.stubEnv('NATIVELY_QWEN_FALLBACK', '1');
        tags = [INKLING, QWEN];
        (fetch as any).mockImplementation(async (url: string) => {
            if (String(url).endsWith('/api/tags')) return tagsResponse();
            return { ok: false, status: 500, statusText: 'x' };
        });
        const h = new LLMHelper(undefined, true, 'missing:1');
        await vi.waitFor(() => expect((h as any).ollamaModel).toBe(QWEN));
    });
});

describe('streamWithOllama carries the runner options of the legs (fix round 1, F1)', () => {
    const drain = async (h: LLMHelper, imagePaths?: string[]) => { for await (const _ of (h as any).streamWithOllama('q', undefined, 'sys', imagePaths)) void _; };
    const mk = (model: string) => { tags = [model]; const h = new LLMHelper(undefined, true, model); return h; };
    const img = path.join(os.tmpdir(), 'qwen-runner-opts-test.png');   // not a decodable image: sharp fails, the raw-bytes fallback still yields an images array
    beforeEach(() => fs.writeFileSync(img, Buffer.from('not-a-png')));
    afterEach(() => fs.rmSync(img, { force: true }));
    const lastBody = () => calls[calls.length - 1].body;

    it('fallback model, text request (/api/generate): num_ctx + num_batch added, temperature unchanged', async () => {
        const h = mk(QWEN);
        await vi.waitFor(() => expect(generates().length).toBeGreaterThan(0));
        calls = [];
        await drain(h);
        expect(calls[0].url).toMatch(/\/api\/generate$/);
        expect(lastBody().options).toEqual({ temperature: 0.7, num_ctx: OPTIONS.num_ctx, num_batch: OPTIONS.num_batch });
    });
    it('fallback model, image request (/api/chat): num_ctx + num_batch added, temperature unchanged', async () => {
        const h = mk(QWEN);
        await vi.waitFor(() => expect(generates().length).toBeGreaterThan(0));
        calls = [];
        await drain(h, [img]);
        expect(calls[0].url).toMatch(/\/api\/chat$/);
        expect(lastBody().options).toEqual({ temperature: 0.2, num_ctx: OPTIONS.num_ctx, num_batch: OPTIONS.num_batch });
    });
    it('another model: both requests keep exactly their old options', async () => {
        const h = mk('gemma4:e4b');
        await vi.waitFor(() => expect(generates().length).toBeGreaterThan(0));
        calls = [];
        await drain(h);
        expect(lastBody().options).toEqual({ temperature: 0.7 });
        await drain(h, [img]);
        expect(lastBody().options).toEqual({ temperature: 0.2 });
    });
});
