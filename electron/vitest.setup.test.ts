import { describe, it, expect } from 'vitest';

// q4-1210 Task 1 / L-h: the setup pins both new flags off and extends the real-fetch backstop to the llama-server ports.
describe('vitest.setup: local model servers are unreachable with the real fetch', () => {
    it('the answer guard is pinned off and the llama backup is unset', () => {
        expect(process.env.NATIVELY_ANSWER_GUARD).toBe('0');
        expect(process.env.NATIVELY_LOCAL_LLAMA).toBeUndefined();
    });
    for (const port of [11434, 8091, 8092]) {
        it(`a real fetch to 127.0.0.1:${port} throws before any connection`, () => {
            expect(() => fetch(`http://127.0.0.1:${port}/health`)).toThrow(/local model server/);
        });
    }
    it('localhost and [::1] are covered too, and another port is not', () => {
        expect(() => fetch('http://localhost:8092/v1/chat/completions')).toThrow(/local model server/);
        expect(() => fetch('http://[::1]:8091/health')).toThrow(/local model server/);
    });
});
