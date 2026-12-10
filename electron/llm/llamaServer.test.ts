// q4-1210 Task 6 ("config") and Task 7 ("lifecycle"): llama-server as the local backup behind NATIVELY_LOCAL_LLAMA (default OFF).
// No process is spawned and no port is touched here: every effect is injected.
import { describe, it, expect } from 'vitest';
import * as path from 'path';
import { QWEN_FALLBACK_ENV } from './qwenFallback';
import {
    localLlamaEnabled, llamaConfig, llamaArgs, describeLocalLlamaAtStartup, LLAMA_LOAD_MODE_NONE, LLAMA_LOAD_TIMEOUT_MS,
} from './llamaServer';

const HOME = 'C:\\Users\\tester';
const j = (...p: string[]) => path.join(HOME, ...p);

describe('config: the flag', () => {
    it('unset, empty and "0" are off; "1" is on', () => {
        expect(localLlamaEnabled({})).toBe(false);
        expect(localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: '' })).toBe(false);
        expect(localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: ' 0 ' })).toBe(false);
        expect(localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: '1' })).toBe(true);
    });
    it('anything else throws, naming the variable', () => {
        expect(() => localLlamaEnabled({ NATIVELY_LOCAL_LLAMA: 'yes' })).toThrow(/NATIVELY_LOCAL_LLAMA="yes"/);
    });
    it('is read per call (a flip between two calls is seen)', () => {
        const env: NodeJS.ProcessEnv = { NATIVELY_LOCAL_LLAMA: '1' };
        const a = localLlamaEnabled(env);
        env.NATIVELY_LOCAL_LLAMA = '0';
        expect([a, localLlamaEnabled(env)]).toEqual([true, false]);
    });
});

describe('config: values', () => {
    it('defaults come from the injected home directory; the port is 8092 (the lab owns 8091)', () => {
        expect(llamaConfig({}, HOME)).toEqual({
            exe: j('natively-models', 'llama.cpp', 'b13016', 'llama-server.exe'),
            model: j('natively-models', 'dl-1207gsq', 'Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf'),
            port: 8092,
            pidFile: j('.natively', 'llama-server.pid'),
            logFile: j('.natively', 'llama-server.log'),
        });
    });
    it('NATIVELY_LLAMA_EXE / _MODEL / _PORT override', () => {
        const c = llamaConfig({ NATIVELY_LLAMA_EXE: 'D:\\x\\llama-server.exe', NATIVELY_LLAMA_MODEL: 'D:\\x\\m.gguf', NATIVELY_LLAMA_PORT: '9000' }, HOME);
        expect(c).toMatchObject({ exe: 'D:\\x\\llama-server.exe', model: 'D:\\x\\m.gguf', port: 9000 });
        expect(c.pidFile).toBe(j('.natively', 'llama-server.pid'));   // the pid file is fixed, never an override
    });
    it('a bad port throws', () => {
        for (const bad of ['0', 'abc', '70000', '80.5', '-1']) expect(() => llamaConfig({ NATIVELY_LLAMA_PORT: bad }, HOME), bad).toThrow(/NATIVELY_LLAMA_PORT/);
    });
    it('the health cap is 240 s (Ollama cold load SP1 228 s; q4-1209 loads 15-23 s)', () => {
        expect(LLAMA_LOAD_TIMEOUT_MS).toBe(240_000);
    });
});

describe('config: the command line (q4-1209 config.mjs R0_FLAGS + flags.mjs buildArgs, port changed)', () => {
    const cfg = llamaConfig({}, HOME);
    const base = ['-m', cfg.model, '-ngl', '99', '-c', '16384', '-fa', 'on', '-b', '2048', '-ub', '1024', '-np', '1', '--cache-ram', '24576', '--jinja'];
    it('LLAMA_LOAD_MODE_NONE is false until PREREG step 1 passes (a later task flips it)', () => {
        expect(LLAMA_LOAD_MODE_NONE).toBe(false);
    });
    it('without -lm none: the exact array', () => {
        expect(llamaArgs(cfg, false)).toEqual([...base, '--port', '8092']);
    });
    it('with -lm none: -lm none sits after --jinja and before --port', () => {
        expect(llamaArgs(cfg, true)).toEqual([...base, '-lm', 'none', '--port', '8092']);
    });
    it('the default follows the constant', () => {
        expect(llamaArgs(cfg)).toEqual(llamaArgs(cfg, LLAMA_LOAD_MODE_NONE));
    });
    it('the port in the args is the configured one', () => {
        expect(llamaArgs(llamaConfig({ NATIVELY_LLAMA_PORT: '9000' }, HOME), false).slice(-2)).toEqual(['--port', '9000']);
    });
});

describe('config: the startup lines', () => {
    it('the Qwen fallback flag is spelled as qwenFallback.ts spells it (llamaServer names it, does not import it)', () => {
        expect(() => describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1', [QWEN_FALLBACK_ENV]: '0' }, () => true, HOME)).toThrow(/needs the Qwen fallback on/);
    });
    const both = () => true;
    it('flag off: one line, nothing read', () => {
        expect(describeLocalLlamaAtStartup({}, () => { throw new Error('must not touch the disk'); }, HOME)).toEqual(['[Main] local llama: off']);
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '0', NATIVELY_LLAMA_PORT: 'junk' }, both, HOME)).toEqual(['[Main] local llama: off']);   // overrides are read only with the flag on
    });
    it('flag on, both files present: model basename, port and the exact args', () => {
        const [line, ...rest] = describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1' }, both, HOME);
        expect(rest).toEqual([]);
        const cfg = llamaConfig({}, HOME);
        expect(line).toBe(`[Main] local llama: on model=Qwen4-35B-A3B-GSQ-RCO-Q2_K_XL-00001-of-00002.gguf port=8092 args=${llamaArgs(cfg).join(' ')}`);
    });
    it('flag on, the exe or the model missing: UNAVAILABLE naming which (the exe first)', () => {
        const cfg = llamaConfig({}, HOME);
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1' }, (p) => p !== cfg.exe, HOME)).toEqual(['[Main] local llama: UNAVAILABLE missing exe']);
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1' }, (p) => p !== cfg.model, HOME)).toEqual(['[Main] local llama: UNAVAILABLE missing model']);
        expect(describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1' }, () => false, HOME)).toEqual(['[Main] local llama: UNAVAILABLE missing exe']);
    });
    it('flag on with NATIVELY_QWEN_FALLBACK=0 throws at describe time (the backup is a leg of the fallback)', () => {
        expect(() => describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: '1', NATIVELY_QWEN_FALLBACK: '0' }, both, HOME)).toThrow(/NATIVELY_QWEN_FALLBACK/);
    });
    it('a junk flag value throws', () => {
        expect(() => describeLocalLlamaAtStartup({ NATIVELY_LOCAL_LLAMA: 'maybe' }, both, HOME)).toThrow(/NATIVELY_LOCAL_LLAMA/);
    });
});
