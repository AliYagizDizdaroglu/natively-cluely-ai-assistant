// The hooks in LLMHelper's hedge and the engine, over the real LLMHelper with a stubbed Gemini SDK and fetch, on a fake clock.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn() },
    safeStorage: { isEncryptionAvailable: () => false, encryptString: (s: string) => Buffer.from(s), decryptString: (b: Buffer) => b.toString() },
    ipcMain: { handle: vi.fn(), on: vi.fn() },
}));
vi.mock('@google/genai', async () => (await import('../llm/hedgeTestKit')).sdkModule());

import { LLMHelper } from '../LLMHelper';
import { qwenBreakerReset, qwenBreakerFailure } from '../llm/qwenFallback';
import { answerContext } from '../llm/promptCapture';
import { plan, resetSdk, captureConsole, ollamaFetch, ollamaPlan, resetOllama, type SdkStep, type OllamaStep } from '../llm/hedgeTestKit';
import { createCallTimings, setActiveCallTimings } from './callTimings';

const ENV = ['NATIVELY_VERBAL_HEDGE', 'NATIVELY_VERBAL_HEDGE_TRIGGER_MS', 'NATIVELY_QWEN_FALLBACK', 'NATIVELY_QWEN_SHADOW', 'NATIVELY_QWEN_START_MS', 'NATIVELY_QWEN_STALL_MS'];
const saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]]));
let dir: string;
let cons: ReturnType<typeof captureConsole>;
const START = new Date('2026-11-25T00:00:00Z').getTime();
const ID = '11111111-aaaa-4bbb-8ccc-000000000001';

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(START);
    for (const k of ENV) delete process.env[k];
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cth-'));
    resetSdk(); resetOllama();
    vi.stubGlobal('fetch', ollamaFetch);
    cons = captureConsole();
    qwenBreakerReset();
});
afterEach(() => {
    setActiveCallTimings(null);
    cons.restore();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    fs.rmSync(dir, { recursive: true, force: true });
    for (const k of ENV) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
});

/** One answer of turn 3 through the hedge; returns its stored row. */
async function row(sdk: SdkStep[], ollama: OllamaStep[] = [], before?: () => void) {
    const t = createCallTimings({ dir, now: () => Date.now() - START });
    setActiveCallTimings(t);
    t.started(ID, 0);
    t.decided(3, { voiceStoppedAt: null, finalAt: null });
    before?.();
    plan.push(...sdk); ollamaPlan.push(...ollama);
    const ctl = new AbortController();
    await vi.advanceTimersByTimeAsync(40);   // decided at 0, asked at 40
    const done = answerContext.run({ turn: 3 }, async () => {
        try { for await (const _ of new LLMHelper('fake-gemini-key').streamVerbalWithGeminiFlash('How would you shard this?', 'SYS', undefined, undefined, false, ctl.signal)) { /* drain */ } } catch { /* a failed round */ }
    });
    await vi.advanceTimersByTimeAsync(31_000);
    ctl.abort();
    await done;
    t.stopped(ID, 1);
    return JSON.parse(fs.readFileSync(path.join(dir, `${ID}.json`), 'utf8')).rows[0];
}

describe('call timing hooks in the hedge', () => {
    it('the front answering at once: asked is noted, no backup, no Qwen', async () => {
        expect(await row([['Shard by tenant id.']])).toMatchObject({ askedAt: 40, backup: null, qwen: null });
    });
    it('a silent front: backup reason=trigger', async () => {
        expect(await row(['stall', ['Shard by tenant id.']])).toMatchObject({ askedAt: 40, backup: 'trigger', qwen: null });
    });
    it('a front that fails before its first word: backup reason=front-error', async () => {
        expect(await row(['error', ['Shard by tenant id.']])).toMatchObject({ backup: 'front-error' });
    });
    it('a front that ends empty: backup reason=front-empty', async () => {
        expect(await row(['empty', ['Shard by tenant id.']])).toMatchObject({ backup: 'front-empty' });
    });
    it('both Gemini legs silent: Qwen reason=stall', async () => {
        expect(await row(['stall', 'stall'], [{ pieces: ['Shard by tenant.'] }])).toMatchObject({ backup: 'trigger', qwen: 'stall' });
    });
    it('both Gemini legs empty: Qwen reason=both-failed', async () => {
        expect(await row(['empty', 'empty'], [{ pieces: ['Shard by tenant.'] }])).toMatchObject({ qwen: 'both-failed' });
    });
    it('the breaker open: Qwen reason=breaker, no second Gemini request', async () => {
        const r = await row(['stall'], [{ pieces: ['Shard by tenant.'] }], () => { for (let i = 0; i < 3; i++) qwenBreakerFailure('drill'); });
        expect(r).toMatchObject({ qwen: 'breaker', backup: null });
    });
    it('the winner dying mid-answer: the re-ask is a backup, reason=mid-answer', async () => {
        expect(await row([{ thenFail: ['Shard by '] }, ['Shard by tenant id.']])).toMatchObject({ backup: 'mid-answer' });
    });
});
