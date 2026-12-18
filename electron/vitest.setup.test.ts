import { describe, it, expect } from 'vitest';

// q4-1210 Task 1 / L-h: the setup pins both new flags off and extends the real-fetch backstop to the llama-server ports.
describe('vitest.setup: local model servers are unreachable with the real fetch', () => {
    it('the answer guard and the llama backup (default ON in the app since q4-default) are pinned off', () => {
        expect(process.env.NATIVELY_ANSWER_GUARD).toBe('0');
        expect(process.env.NATIVELY_LOCAL_LLAMA).toBe('0');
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

// q4-default C9/N1/N4: a partial child_process guard. Only the binaries that would touch the real llama-server, the real pid file's
// process or the machine's memory probes are refused; every other spawn (the watchdog tests' node, spawnSync of the export scripts) passes.
describe('vitest.setup: the child_process guard (N1, N4)', () => {
    it('the RED-safe call: a refused binary throws before anything starts (nvidia-smi --help is harmless even without the guard)', async () => {
        const cp = await import('child_process');
        expect(() => cp.execFile('nvidia-smi', ['--help'], () => undefined)).toThrow(/child_process guard/);
    });
    it('every guarded name is refused by spawn, spawnSync, execFile and execFileSync, by basename, with or without .exe and a path', async () => {
        const cp = await import('child_process');
        for (const f of ['llama-server.exe', 'C:/x/llama-server.exe', 'taskkill', 'netstat', 'nvidia-smi', 'powershell', 'C:/Windows/System32/taskkill.exe', 'C:\\x\\llama-server.exe']) {
            expect(() => cp.spawn(f, [], {}), f).toThrow(/child_process guard/);
            expect(() => cp.spawnSync(f, []), f).toThrow(/child_process guard/);
            expect(() => cp.execFile(f, [], () => undefined), f).toThrow(/child_process guard/);
            expect(() => cp.execFileSync(f, []), f).toThrow(/child_process guard/);
        }
    });
    it('the node: prefix is guarded too', async () => {
        const cp = await import('node:child_process');
        expect(() => cp.spawn('taskkill', [], {})).toThrow(/child_process guard/);
    });
    it('another binary passes through to the real one (the watchdog tests and the export scripts spawn node)', async () => {
        const cp = await import('child_process');
        const r = cp.spawnSync(process.execPath, ['-e', 'process.exit(7)']);
        expect(r.status).toBe(7);
        expect(cp.execFileSync(process.execPath, ['-p', '1+1'], { encoding: 'utf8' }).trim()).toBe('2');
    });
    it('the guard reaches a SOURCE module: llamaServer own import * as cp (probeResources() with no argument uses the default runner) rejects with the guard message', async () => {
        const { probeResources } = await import('./llm/llamaServer');
        await expect(probeResources()).rejects.toThrow(/child_process guard/);
    });
});
