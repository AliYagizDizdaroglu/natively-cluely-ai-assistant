// T1 (SPEC-qwen-fallback): with NATIVELY_QWEN_FALLBACK off, every hedge scenario equals the f5179279 baseline: the chunks, the SDK calls
// (model:level, in order) and every console line. The fixture was recorded from the UNCHANGED code (HEDGE_BASELINE_RECORD=1) before
// the first edit of the fallback work. Also: fetch is never called, and the Qwen shadow's Ollama request body is byte-equal.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
vi.mock('@google/genai', async () => (await import('./hedgeTestKit')).sdkModule());

import { LLMHelper } from '../LLMHelper';
import { WhatToAnswerLLM } from './WhatToAnswerLLM';
import { AnswerTimeoutError } from './AnswerTimeoutError';
import { runQwenShadow, resetQwenShadowForTest } from './qwenShadow';
import { plan, resetSdk, sdkLevels, captureConsole, ollamaFetch, resetOllama, type SdkStep } from './hedgeTestKit';

const FIXTURE = path.resolve(__dirname, 'hedgeBaseline.f5179279.json');
const TECHNICAL = { intent: 'general', confidence: 0.9, answerShape: '' } as any;

type Scenario = { name: string; steps: SdkStep[]; capMs?: number };
const SCENARIOS: Scenario[] = [
    { name: 'front-wins', steps: [{ delay: 1000, chunks: ['Front answered.'] }] },
    { name: 'back-wins-after-trigger', steps: [{ delay: 9000, chunks: ['Slow front.'] }, { delay: 500, chunks: ['Back answered.'] }] },
    { name: 'front-error-back-wins', steps: ['error', ['Back answered.']] },
    { name: 'front-wins-after-trigger-back-stalls', steps: [{ delay: 4000, chunks: ['Front answered late.'] }, 'stall'] },
    { name: 'back-errors-front-wins-after-trigger', steps: [{ delay: 4000, chunks: ['Front answered late.'] }, 'error'] },
    { name: 'both-503-then-redirect-answers', steps: ['error', 'error', ['Redirect answered.']] },
    { name: 'all-four-503', steps: ['error', 'error', 'error', 'error'] },
    { name: 'both-empty', steps: ['empty', 'empty'] },
    { name: 'both-stall-until-cap', steps: ['stall', 'stall'], capMs: 30000 },
    { name: 'winner-dies-mid-answer-reask', steps: [{ thenFail: ['A first sentence is spoken here. '] }, ['The re-ask answered.']] },
];

async function runScenario(s: Scenario) {
    resetSdk();
    plan.push(...s.steps);
    const cons = captureConsole();
    const ctl = new AbortController();
    const cap = s.capMs !== undefined ? setTimeout(() => ctl.abort(new AnswerTimeoutError(s.capMs!)), s.capMs) : undefined;
    const chunks: string[] = [];
    let error: string | null = null;
    const gen = new WhatToAnswerLLM(new LLMHelper('fake-gemini-key')).generateStream('How would you shard this?', undefined, TECHNICAL, undefined, false, undefined, undefined, undefined, undefined, ctl.signal);
    const done = (async () => { try { for await (const c of gen) chunks.push(c); } catch (e) { error = (e as Error).message; } })();
    await vi.advanceTimersByTimeAsync(45000);
    await done;
    if (cap) clearTimeout(cap);
    cons.restore();
    const ROOT = path.resolve(__dirname, '..', '..');   // the checkout's own path appears in one pre-existing ModesManager line
    return { chunks, sdk: sdkLevels(), error, lines: cons.lines.map((l) => l.split(ROOT).join('<ROOT>')) };
}

const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_QWEN_SHADOW', 'NATIVELY_GEMINI_THINKING_LEVEL', 'NATIVELY_VERBAL_PRIMARY_MODEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T00:00:00Z'));
    for (const k of ENV) delete process.env[k];
    process.env.NATIVELY_QWEN_FALLBACK = '0';   // off is explicit now that the fallback is on by default
    resetSdk(); resetOllama();
    vi.stubGlobal('fetch', ollamaFetch);
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

async function shadowBody(): Promise<string> {
    resetQwenShadowForTest();
    let body = '';
    const fetchImpl = (async (_u: string, init: RequestInit) => { body = String(init.body); return new Response(new ReadableStream({ start(c) { c.close(); } })); }) as unknown as typeof fetch;
    const cons = captureConsole();
    await runQwenShadow({ t0: 0, hedgeFront: 'gemini-3.5-flash-lite', systemInstruction: 'SYS', userMessage: 'USER' }, { NATIVELY_QWEN_SHADOW: '1' }, fetchImpl);
    cons.restore();
    return body;
}

describe('T1: flag off equals the f5179279 baseline', () => {
    it('every hedge scenario: chunks, SDK calls, console lines; fetch never called', async () => {
        const got: Record<string, unknown> = {};
        for (const s of SCENARIOS) got[s.name] = await runScenario(s);
        got['shadow-request-body'] = await shadowBody();
        if (process.env.HEDGE_BASELINE_RECORD === '1') {
            fs.writeFileSync(FIXTURE, JSON.stringify({ recordedFrom: 'f5179279 (unchanged code)', scenarios: got }, null, 2) + '\n');
            return;
        }
        const want = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')).scenarios;
        for (const s of SCENARIOS) expect(got[s.name], s.name).toEqual(want[s.name]);
        expect(got['shadow-request-body']).toBe(want['shadow-request-body']);
        expect(ollamaFetch).not.toHaveBeenCalled();
        for (const s of SCENARIOS) for (const l of (got[s.name] as { lines: string[] }).lines) expect(l).not.toMatch(/qwen breaker:|qwen warm:|qwen leg:|qwen early-read:/);
    });
});
