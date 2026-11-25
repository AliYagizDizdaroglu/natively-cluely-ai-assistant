import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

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
        vi.stubEnv('NATIVELY_QWEN_FALLBACK', '');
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
