import { describe, it, expect, vi, afterEach } from 'vitest';
import { waitAtMost } from './waitAtMost';

afterEach(() => vi.useRealTimers());

describe('waitAtMost', () => {
    it('resolves when the promise does, without calling onTimeout and without a timer left behind', async () => {
        vi.useFakeTimers();
        const onTimeout = vi.fn();
        await waitAtMost(Promise.resolve(1), 120_000, onTimeout);
        expect(onTimeout).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('resolves after the limit with onTimeout called once when the promise never settles', async () => {
        vi.useFakeTimers();
        const onTimeout = vi.fn();
        let done = false;
        const w = waitAtMost(new Promise(() => {}), 120_000, onTimeout).then(() => { done = true; });
        await vi.advanceTimersByTimeAsync(119_999);
        expect(done).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        await w;
        expect(onTimeout).toHaveBeenCalledTimes(1);
    });

    it('a rejecting promise also ends the wait', async () => {
        const onTimeout = vi.fn();
        await waitAtMost(Promise.reject(new Error('x')), 1000, onTimeout);
        expect(onTimeout).not.toHaveBeenCalled();
    });
});
