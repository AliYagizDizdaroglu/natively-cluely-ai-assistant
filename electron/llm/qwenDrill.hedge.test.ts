// SPEC-qwen-fallback T19: what the Gemini-fail drill DOES inside the hedge: both@n, stall@n, b31@a-b. No SDK call for a drilled leg, a
// drilled leg is never counted by the breaker, and b31's one entry record per answer opens the breaker at exactly the N-th answer.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
vi.mock('@google/genai', async () => (await import('./hedgeTestKit')).sdkModule());

import { LLMHelper } from '../LLMHelper';
import { WhatToAnswerLLM } from './WhatToAnswerLLM';
import { AnswerTimeoutError } from './AnswerTimeoutError';
import { qwenBreakerReset, qwenBreakerSnapshot } from './qwenFallback';
import { armGeminiFailDrill, clearGeminiFailDrill } from '../services/faultDrill';
import { plan, resetSdk, sdkModels, generateContentStream, captureConsole, ollamaFetch, ollamaPlan, resetOllama, chatCalls, type SdkStep, type OllamaStep } from './hedgeTestKit';

const TECHNICAL = { intent: 'general', confidence: 0.9, answerShape: '' } as any;
const MSG = 'How would you shard this?';
const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_QWEN_SHADOW', 'NATIVELY_QWEN_BREAKER_N', 'NATIVELY_QWEN_BREAKER_MIN', 'NATIVELY_QWEN_START_MS', 'NATIVELY_QWEN_STALL_MS', 'NATIVELY_GEMINI_THINKING_LEVEL', 'NATIVELY_VERBAL_PRIMARY_MODEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
let cons: ReturnType<typeof captureConsole>;
beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T00:00:00Z'));
    for (const k of ENV) delete process.env[k];
    process.env.NATIVELY_QWEN_FALLBACK = '1';
    resetSdk(); resetOllama();
    vi.stubGlobal('fetch', ollamaFetch);
    cons = captureConsole();
    qwenBreakerReset();
    clearGeminiFailDrill();
    cons.lines.length = 0;
});
afterEach(() => {
    cons.restore(); clearGeminiFailDrill();
    vi.useRealTimers(); vi.unstubAllGlobals();
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});
const arm = (spec: string) => expect(armGeminiFailDrill(spec, { packaged: false, harness: true, qwenOn: true })).toBe(true);
const has = (re: RegExp) => cons.lines.some((l) => re.test(l));
const spoken = (chunks: string[]) => chunks.join('').replace(/__model_source:[^_]*__/g, '').trim();

async function round(o: { sdk: SdkStep[]; ollama?: OllamaStep[]; advance?: number }) {
    resetSdk(); resetOllama();
    plan.push(...o.sdk); ollamaPlan.push(...(o.ollama ?? []));
    const ctl = new AbortController();
    const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(30000)), 30000);
    const gen = new LLMHelper('fake-gemini-key').streamVerbalWithGeminiFlash(MSG, 'SYS', undefined, undefined, false, ctl.signal);
    const chunks: string[] = []; let error: Error | null = null;
    const done = (async () => { try { for await (const c of gen) chunks.push(c); } catch (e) { error = e as Error; } clearTimeout(cap); })();
    await vi.advanceTimersByTimeAsync(o.advance ?? 12000);
    await done;
    return { chunks, error: error as Error | null };
}
async function answer(o: { ollama?: OllamaStep[] }) {
    resetSdk(); resetOllama();
    ollamaPlan.push(...(o.ollama ?? []));
    const ctl = new AbortController();
    const cap = setTimeout(() => ctl.abort(new AnswerTimeoutError(30000)), 30000);
    const gen = new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream(MSG, undefined, TECHNICAL, undefined, false, undefined, undefined, undefined, undefined, ctl.signal);
    const chunks: string[] = [];
    const done = (async () => { try { for await (const c of gen) chunks.push(c); } catch { /* the test reads the chunks */ } clearTimeout(cap); })();
    await vi.advanceTimersByTimeAsync(31000);
    await done;
    return { chunks };
}
const ok = (ms: number): SdkStep => ({ delay: ms, chunks: ['Front answered.'] });

describe('T19: the drill inside the hedge', () => {
    it('both@2: answer 2 fails in BOTH rounds with 0 SDK calls; Qwen answers it (E, redirect round); answer 1 is untouched', async () => {
        arm('both@2');
        await answer({});   // answer 1: no drill token; the SDK stub's unplanned text answers it, only the ordinal matters
        const a2 = await answer({ ollama: [{ pieces: ['Qwen rescued it.'] }] });
        expect(generateContentStream).not.toHaveBeenCalled();
        expect(spoken(a2.chunks)).toBe('Qwen rescued it.');
        expect(has(/\[Drill\] gemini-fail answer=2 kind=both round=first$/)).toBe(true);
        expect(has(/\[Drill\] gemini-fail answer=2 kind=both round=redirect$/)).toBe(true);
        expect(has(/qwen leg: start reason=both-failed round=redirect /)).toBe(true);
        expect(qwenBreakerSnapshot().count).toBe(0);   // a drilled failure is never counted
    });   // mutation: the SDK is called by a drilled leg / drilled errors counted
    it('stall@1: the legs never yield until aborted (0 SDK calls); S starts Qwen at 10 s; the stalled 3.1 leg is not counted', async () => {
        arm('stall@1');
        const a = await answer({ ollama: [{ pieces: ['Qwen at ten.'] }] });
        expect(generateContentStream).not.toHaveBeenCalled();
        expect(spoken(a.chunks)).toBe('Qwen at ten.');
        expect(has(/qwen leg: start reason=stall round=first /)).toBe(true);
        expect(has(/3\.1-lite failure/)).toBe(false);
        expect(qwenBreakerSnapshot().count).toBe(0);
    });   // mutation: a drilled stall is counted
    it('b31@1-3: exactly one counted failure per answer; OPEN at the 3rd answer\'s entry (not the 2nd), even when 3.5 wins before 2.5 s; its back is qwen-local', async () => {
        arm('b31@1-3');
        await round({ sdk: [ok(3000)] });   // 3.1 back (drilled 503, not counted) is started at 2500
        expect(cons.lines.filter((l) => /qwen breaker: 3\.1-lite failure/.test(l))).toEqual(['[LLMHelper] qwen breaker: 3.1-lite failure 1/3 (drill)']);
        await round({ sdk: [ok(1000)] });   // 3.5 wins before the trigger: the record is still made at entry
        expect(qwenBreakerSnapshot()).toMatchObject({ state: 'CLOSED', count: 2 });
        expect(has(/qwen breaker: OPEN/)).toBe(false);
        cons.lines.length = 0;
        await round({ sdk: [ok(1000)] });
        const brk = cons.lines.filter((l) => l.includes('qwen breaker:'));
        expect(brk).toEqual(['[LLMHelper] qwen breaker: 3.1-lite failure 3/3 (drill)', '[LLMHelper] qwen breaker: OPEN 10min']);
        expect(has(/verbal hedge: front=gemini-3\.5-flash-lite back=qwen-local trigger=2500ms$/)).toBe(true);
        expect(sdkModels()).toEqual(['gemini-3.5-flash-lite']);   // the drilled 3.1 never reached the SDK
    });   // mutation: the record applied after the back is chosen (OPEN a answer late); drilled leg errors counted (OPEN early)
    it('b31: a 3.1 leg of a drilled answer rejects with the synthetic 503 and costs no SDK call', async () => {
        arm('b31@1-3');
        await round({ sdk: [ok(3000)], ollama: [{ pieces: ['unused'] }] });
        expect(sdkModels()).toEqual(['gemini-3.5-flash-lite']);
        expect(has(/gemini-3\.1-flash-lite failed before its first token: drill: synthetic 3\.1-lite 503/)).toBe(true);
        expect(chatCalls().length).toBe(0);
    });
    it('no drill armed: nothing changes (the ordinal is not even counted)', async () => {
        await round({ sdk: [ok(3000), 'error'] });
        expect(has(/\[Drill\]/)).toBe(false);
        expect(sdkModels().length).toBe(2);
    });
});
