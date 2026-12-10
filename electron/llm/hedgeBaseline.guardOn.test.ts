// q4-1210 Task 3: the ten hedge scenarios of hedgeBaseline.test.ts run with the answer guard ON. The fixture (f5179279, read only, never
// re-recorded) is the oracle: chunks, SDK calls and every console line equal it once the guard's own `[Answer] guard:` lines are set
// aside, and those lines are counted per scenario.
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

const ENV = ['NATIVELY_ANSWER_GUARD', 'NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_QWEN_SHADOW', 'NATIVELY_GEMINI_THINKING_LEVEL', 'NATIVELY_VERBAL_PRIMARY_MODEL'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-25T00:00:00Z'));
    for (const k of ENV) delete process.env[k];
    process.env.NATIVELY_QWEN_FALLBACK = '0';   // off is explicit now that the fallback is on by default
    process.env.NATIVELY_ANSWER_GUARD = '1';
    resetSdk(); resetOllama();
    vi.stubGlobal('fetch', ollamaFetch);
});
afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

/** Guard lines each scenario logs: one per guarded stream that reached a decision. A stream that fails or stalls before any chunk never reaches one. */
const GUARD_LINES: Record<string, number> = {
    'front-wins': 1, 'back-wins-after-trigger': 1, 'front-error-back-wins': 1, 'front-wins-after-trigger-back-stalls': 1,
    'back-errors-front-wins-after-trigger': 1, 'both-503-then-redirect-answers': 1, 'all-four-503': 0, 'both-empty': 1,   // both-empty: an empty stream still reaches the guard's end-of-stream decision (pass held=0c, nothing to hold)
   
    'both-stall-until-cap': 0, 'winner-dies-mid-answer-reask': 2,
};

describe('guard ON equals the f5179279 baseline outside its own lines', () => {
    it('every hedge scenario: same chunks, SDK calls, error and console lines; the guard lines counted', async () => {
        const want = JSON.parse(fs.readFileSync(FIXTURE, 'utf8')).scenarios;
        for (const s of SCENARIOS) {
            const got = await runScenario(s);
            const guard = got.lines.filter((l) => l.startsWith('[Answer] guard:'));
            const rest = got.lines.filter((l) => !l.startsWith('[Answer] guard:'));
            expect({ ...got, lines: rest }, s.name).toEqual(want[s.name]);
            expect(guard.length, `${s.name}: guard lines ${JSON.stringify(guard)}`).toBe(GUARD_LINES[s.name]);
            for (const l of guard) expect(l, s.name).toMatch(/^\[Answer\] guard: pass held=\d+c \d+ms$/);
        }
        expect(ollamaFetch).not.toHaveBeenCalled();
    });
});