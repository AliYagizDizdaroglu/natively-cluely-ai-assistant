// q4-1210 Task 8: with NATIVELY_LOCAL_LLAMA=1 the meeting scope drives llama-server instead of Ollama: start spawns it (NO Ollama request),
// end stops it, a quit kills it synchronously and is never held. OFF (the default): the Ollama path of qwenFallbackMeeting.test.ts, unchanged.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const llama = vi.hoisted(() => ({ startLlama: vi.fn(async () => undefined), stopLlama: vi.fn(async () => undefined), killLlamaSync: vi.fn() }));
vi.mock('./llamaServer', async (orig) => ({ ...(await orig<typeof import('./llamaServer')>()), ...llama }));

import { qwenMeetingStart, qwenMeetingEnd, qwenQuitRelease, qwenBreakerFailure, qwenBreakerEntry, qwenBreakerSnapshot, qwenBreakerReset } from './qwenFallback';
import { captureConsole } from './hedgeTestKit';

const LLAMA = { NATIVELY_QWEN_FALLBACK: '1', NATIVELY_LOCAL_LLAMA: '1' } as NodeJS.ProcessEnv;
const OLLAMA = { NATIVELY_QWEN_FALLBACK: '1' } as NodeJS.ProcessEnv;
let cons: ReturnType<typeof captureConsole>;
const fetchStub = vi.fn(async () => new Response('{"done":true}', { status: 200 })) as unknown as typeof fetch;
beforeEach(() => {
    llama.startLlama.mockClear(); llama.stopLlama.mockClear(); llama.killLlamaSync.mockClear();
    (fetchStub as unknown as ReturnType<typeof vi.fn>).mockClear();
    cons = captureConsole();
    qwenBreakerReset();
    cons.lines.length = 0;
});
afterEach(() => { cons.restore(); });
const openIt = () => { for (let i = 0; i < 3; i++) qwenBreakerFailure('overload'); qwenBreakerEntry(); };

describe('llama ON: the meeting scope', () => {
    it('start: the breaker is reset, llama-server is started with the env, and NO Ollama request is made', async () => {
        openIt();
        expect(qwenBreakerSnapshot().state).toBe('OPEN');
        await qwenMeetingStart(LLAMA, fetchStub);
        expect(qwenBreakerSnapshot()).toMatchObject({ state: 'CLOSED', count: 0 });
        expect(llama.startLlama).toHaveBeenCalledTimes(1);
        expect(llama.startLlama).toHaveBeenCalledWith(LLAMA);
        expect(fetchStub).not.toHaveBeenCalled();
        expect(cons.lines.some((l) => /qwen warm:/.test(l))).toBe(false);
    });
    it('end: llama-server is stopped, the open breaker window is reported once, and no Ollama release is sent', async () => {
        openIt();
        cons.lines.length = 0;
        await qwenMeetingEnd(LLAMA, fetchStub);
        expect(llama.stopLlama).toHaveBeenCalledTimes(1);
        expect(fetchStub).not.toHaveBeenCalled();
        expect(cons.lines.filter((l) => /qwen breaker: window .* \(meeting end\)/.test(l))).toHaveLength(1);
        expect(cons.lines.some((l) => /qwen warm:/.test(l))).toBe(false);
    });
    it('quit: the server is killed synchronously, the quit is NOT held (false, no preventDefault), no fetch; twice is fine', () => {
        const event = { preventDefault: vi.fn() }, quit = vi.fn();
        openIt();
        cons.lines.length = 0;
        expect(qwenQuitRelease(event, quit, LLAMA, fetchStub)).toBe(false);
        expect(cons.lines.filter((l) => /qwen breaker: window .* \(meeting end\)/.test(l))).toHaveLength(1);   // L6: the open window is reported on a quit too
        expect(llama.killLlamaSync).toHaveBeenCalledTimes(1);
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(quit).not.toHaveBeenCalled();
        expect(fetchStub).not.toHaveBeenCalled();
        expect(qwenQuitRelease(event, quit, LLAMA, fetchStub)).toBe(false);
    });
    it('the fallback OFF wins: nothing at all, whatever the llama flag says', async () => {
        const env = { NATIVELY_QWEN_FALLBACK: '0', NATIVELY_LOCAL_LLAMA: '1' } as NodeJS.ProcessEnv;
        await qwenMeetingStart(env, fetchStub);
        await qwenMeetingEnd(env, fetchStub);
        expect(qwenQuitRelease({ preventDefault: vi.fn() }, vi.fn(), env, fetchStub)).toBe(false);
        expect(llama.startLlama).not.toHaveBeenCalled();
        expect(llama.stopLlama).not.toHaveBeenCalled();
        expect(llama.killLlamaSync).not.toHaveBeenCalled();
        expect(fetchStub).not.toHaveBeenCalled();
    });
});

describe('llama OFF: today\'s Ollama path', () => {
    it('start warms Ollama (one /api/generate), end releases it; llama-server is never touched', async () => {
        await qwenMeetingStart(OLLAMA, fetchStub);
        await qwenMeetingEnd(OLLAMA, fetchStub);
        expect((fetchStub as unknown as ReturnType<typeof vi.fn>).mock.calls.filter((c) => String(c[0]).endsWith('/api/generate'))).toHaveLength(2);   // warm + release
        expect(llama.startLlama).not.toHaveBeenCalled();
        expect(llama.stopLlama).not.toHaveBeenCalled();
    });
    it('quit with the llama flag explicit "0": the Ollama release holds the quit as before; the kill is never called', async () => {
        const event = { preventDefault: vi.fn() };
        expect(qwenQuitRelease(event, vi.fn(), { ...OLLAMA, NATIVELY_LOCAL_LLAMA: '0' } as NodeJS.ProcessEnv, fetchStub)).toBe(true);
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        await vi.waitFor(() => expect(fetchStub).toHaveBeenCalled());
        expect(llama.killLlamaSync).not.toHaveBeenCalled();
    });});
