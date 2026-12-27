import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import { qwenShadowEnabled, qwenShadowModel, runQwenShadow, resetQwenShadowForTest, QWEN_SHADOW_DEFAULT_MODEL } from './qwenShadow';

const ARGS = { t0: Date.now(), hedgeFront: 'gemini-3.5-flash-lite', systemInstruction: 'SYS', userMessage: 'USER' };
const ndjson = (lines: object[]) => new Response(new ReadableStream({ start(c) { for (const l of lines) c.enqueue(new TextEncoder().encode(JSON.stringify(l) + '\n')); c.close(); } }));

describe('qwen shadow', () => {
    beforeEach(() => { resetQwenShadowForTest(); vi.restoreAllMocks(); });

    it('is off unless exactly 1 (and the fallback explicitly off: the fallback is on by default)', () => {
        const OFFFB = { NATIVELY_QWEN_FALLBACK: '0' };
        expect(qwenShadowEnabled({ ...OFFFB })).toBe(false);
        expect(qwenShadowEnabled({ ...OFFFB, NATIVELY_QWEN_SHADOW: '0' })).toBe(false);
        expect(qwenShadowEnabled({ ...OFFFB, NATIVELY_QWEN_SHADOW: 'yes' })).toBe(false);
        expect(qwenShadowEnabled({ ...OFFFB, NATIVELY_QWEN_SHADOW: '1' })).toBe(true);
        expect(qwenShadowEnabled({ NATIVELY_QWEN_SHADOW: '1' })).toBe(false);
    });

    it('defaults to the spike model and honours the override', () => {
        expect(qwenShadowModel({})).toBe(QWEN_SHADOW_DEFAULT_MODEL);
        expect(qwenShadowModel({ NATIVELY_QWEN_SHADOW_MODEL: 'other:tag' })).toBe('other:tag');
    });

    it('sends the same two strings with thinking off and the non-thinking sampling', async () => {
        const fetchImpl = vi.fn(async () => ndjson([{ message: { content: 'Hi' } }, { done: true, done_reason: 'stop', eval_count: 1 }]));
        await runQwenShadow(ARGS, {}, fetchImpl as unknown as typeof fetch);
        const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
        expect(body.think).toBe(false);
        expect(body.messages).toEqual([{ role: 'system', content: 'SYS' }, { role: 'user', content: 'USER' }]);
        expect(body.options).toMatchObject({ temperature: 0.7, top_p: 0.8, top_k: 20, presence_penalty: 1.5, num_batch: 2048 });
    });

    it('never throws: an HTTP failure and a stream error are caught', async () => {
        await expect(runQwenShadow(ARGS, {}, (async () => new Response('x', { status: 500 })) as unknown as typeof fetch)).resolves.toBeUndefined();
        await expect(runQwenShadow(ARGS, {}, (async () => ndjson([{ error: 'model not found' }])) as unknown as typeof fetch)).resolves.toBeUndefined();
        await expect(runQwenShadow(ARGS, {}, (async () => { throw new Error('ECONNREFUSED'); }) as unknown as typeof fetch)).resolves.toBeUndefined();
    });

    it('skips a turn while the previous shadow is still running (one call at a time)', async () => {
        let release!: () => void;
        const gate = new Promise<void>((r) => { release = r; });
        const slow = vi.fn(async () => { await gate; return ndjson([{ done: true }]); });
        const first = runQwenShadow(ARGS, {}, slow as unknown as typeof fetch);
        const fast = vi.fn(async () => ndjson([{ done: true }]));
        await runQwenShadow(ARGS, {}, fast as unknown as typeof fetch);
        expect(fast).not.toHaveBeenCalled();
        release(); await first;
        await runQwenShadow(ARGS, {}, fast as unknown as typeof fetch);
        expect(fast).toHaveBeenCalledTimes(1);
    });

    it('is wired in LLMHelper beside the haiku shadow, detached and image-skipping', () => {
        const src = fs.readFileSync(path.resolve(__dirname, '../LLMHelper.ts'), 'utf8');
        expect(src).toMatch(/if \(qwenShadowEnabled\(\)\) \{/);
        expect(src).toMatch(/else void runQwenShadow\(\{ systemInstruction, userMessage, t0, hedgeFront: FRONT \}\);/);
        expect(src).toMatch(/noteQwenShadowSkipped\(\{ systemInstruction, userMessage, t0, hedgeFront: FRONT \}, 'images'\)/);
    });
});
