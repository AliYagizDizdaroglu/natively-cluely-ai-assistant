import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const ON = { NATIVELY_QWEN_FALLBACK: '1', NATIVELY_LOCAL_LLAMA: '0' } as NodeJS.ProcessEnv;   // q4-default: an unset llama flag is ON; this file tests the Ollama release
const OFF = { NATIVELY_QWEN_FALLBACK: '0' } as NodeJS.ProcessEnv;

// The helper keeps one module-level 'already released' flag; each test gets a fresh module.
let qwenQuitRelease: typeof import('./qwenFallback').qwenQuitRelease;
let QWEN_QUIT_RELEASE_CAP_MS: number;
beforeEach(async () => {
    vi.resetModules();
    ({ qwenQuitRelease, QWEN_QUIT_RELEASE_CAP_MS } = await import('./qwenFallback'));
});
afterEach(() => vi.useRealTimers());

describe('qwenQuitRelease (review follow-up C2): the release must land before the process exits', () => {
    it('release resolves: preventDefault once, then quit is called once', async () => {
        const event = { preventDefault: vi.fn() }, quit = vi.fn();
        const fetchStub = vi.fn(async () => ({ ok: true, text: async () => '' })) as unknown as typeof fetch;
        qwenQuitRelease(event, quit, ON, fetchStub);
        expect(event.preventDefault).toHaveBeenCalledTimes(1);
        expect(quit).not.toHaveBeenCalled();
        await vi.waitFor(() => expect(quit).toHaveBeenCalledTimes(1));
        expect(JSON.parse((fetchStub as any).mock.calls[0][1].body)).toMatchObject({ keep_alive: 0 });
    });

    it('release hangs: quit proceeds after the 3000 ms cap, not before', async () => {
        vi.useFakeTimers();
        expect(QWEN_QUIT_RELEASE_CAP_MS).toBe(3000);
        const event = { preventDefault: vi.fn() }, quit = vi.fn();
        const hang = vi.fn(() => new Promise(() => {})) as unknown as typeof fetch;
        qwenQuitRelease(event, quit, ON, hang);
        await vi.advanceTimersByTimeAsync(2999);
        expect(quit).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(quit).toHaveBeenCalledTimes(1);
    });

    it('nothing held (flag off): no preventDefault, no quit call, no fetch', () => {
        const event = { preventDefault: vi.fn() }, quit = vi.fn(), f = vi.fn() as unknown as typeof fetch;
        expect(qwenQuitRelease(event, quit, OFF, f)).toBe(false);
        expect(event.preventDefault).not.toHaveBeenCalled();
        expect(quit).not.toHaveBeenCalled();
        expect(f).not.toHaveBeenCalled();
    });

    it('the second before-quit (from quit()) does not loop: it returns false and releases nothing', async () => {
        const event = { preventDefault: vi.fn() }, quit = vi.fn();
        const f = vi.fn(async () => ({ ok: true, text: async () => '' })) as unknown as typeof fetch;
        expect(qwenQuitRelease(event, quit, ON, f)).toBe(true);
        await vi.waitFor(() => expect(quit).toHaveBeenCalledTimes(1));
        const event2 = { preventDefault: vi.fn() };
        expect(qwenQuitRelease(event2, quit, ON, f)).toBe(false);
        expect(event2.preventDefault).not.toHaveBeenCalled();
        expect(f).toHaveBeenCalledTimes(1);
    });

    // Fix round 1, F4: a second quit DURING the hold.
    it('the pending callback does not call quit() again once another before-quit already went through', async () => {
        vi.useFakeTimers();
        const event = { preventDefault: vi.fn() }, quit = vi.fn();
        const hang = vi.fn(() => new Promise(() => {})) as unknown as typeof fetch;
        expect(qwenQuitRelease(event, quit, ON, hang)).toBe(true);
        const event2 = { preventDefault: vi.fn() };
        expect(qwenQuitRelease(event2, quit, ON, hang)).toBe(false);   // the user quits again: this pass runs the cleanup and the app exits
        expect(event2.preventDefault).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(QWEN_QUIT_RELEASE_CAP_MS + 10);
        expect(quit).not.toHaveBeenCalled();
    });
});
