import { describe, it, expect } from 'vitest';
// @ts-ignore — untyped ESM harness module
import { probeModels, modelRows } from './interview60.gate.mjs';

// statuses: per model, a list consumed call by call (last one repeats)
const harness = (statuses: Record<string, Array<number | string>>) => {
    const calls: string[] = [];
    const logs: string[] = [];
    const idx: Record<string, number> = {};
    return {
        calls, logs,
        alive: async (m: string) => {
            calls.push(m);
            const l = statuses[m];
            const i = idx[m] ?? 0;
            idx[m] = i + 1;
            return l[Math.min(i, l.length - 1)];
        },
        sleep: async () => {},
        log: (s: string) => logs.push(s),
    };
};
const run = (h: ReturnType<typeof harness>) => probeModels({ alive: h.alive, sleep: h.sleep, log: h.log, gapMs: 0 });

describe('interview60 model gate: 3.5-lite is required, 3.1-lite only warns', () => {
    it('3.5 ok x5 + 3.1 503 -> ready, with a WARN naming 3.1 and "not required"', async () => {
        const h = harness({ 'gemini-3.5-flash-lite': [200], 'gemini-3.1-flash-lite': [503] });
        expect(await run(h)).toEqual({ ready: true });
        expect(h.calls.filter((m) => m === 'gemini-3.5-flash-lite')).toHaveLength(5);
        expect(h.calls.filter((m) => m === 'gemini-3.1-flash-lite')).toHaveLength(1);
        expect(h.logs).toContain('WARN  gemini-3.1-flash-lite HTTP 503 (not required)');
    });
    it('3.5 503 -> not ready, reason names 3.5-lite', async () => {
        const h = harness({ 'gemini-3.5-flash-lite': [503], 'gemini-3.1-flash-lite': [200] });
        const r = await run(h);
        expect(r).toEqual({ ready: false, reason: 'gemini-3.5-flash-lite HTTP 503' });
    });
    it('3.5 429 -> quota reason naming 3.5-lite', async () => {
        const h = harness({ 'gemini-3.5-flash-lite': [429], 'gemini-3.1-flash-lite': [200] });
        expect(await run(h)).toEqual({ ready: false, reason: 'gemini-3.5-flash-lite quota (429)' });
    });
    it('3.5 fails on the 3rd call -> not ready (all five must be 200)', async () => {
        const h = harness({ 'gemini-3.5-flash-lite': [200, 200, 500], 'gemini-3.1-flash-lite': [200] });
        const r = await run(h);
        expect(r).toEqual({ ready: false, reason: 'gemini-3.5-flash-lite HTTP 500' });
        expect(h.calls.filter((m) => m === 'gemini-3.5-flash-lite')).toHaveLength(3);
        expect(h.calls).not.toContain('gemini-3.1-flash-lite');
    });
    it('3.1 ok + 3.5 ok -> ready, no WARN', async () => {
        const h = harness({ 'gemini-3.5-flash-lite': [200], 'gemini-3.1-flash-lite': [200] });
        expect(await run(h)).toEqual({ ready: true });
        expect(h.logs.some((l) => l.startsWith('WARN'))).toBe(false);
    });
    it('3.1 429 is a WARN, never a quota stop', async () => {
        const h = harness({ 'gemini-3.5-flash-lite': [200], 'gemini-3.1-flash-lite': [429] });
        expect(await run(h)).toEqual({ ready: true });
        expect(h.logs).toContain('WARN  gemini-3.1-flash-lite HTTP 429 (not required)');
    });
    it('spaces the five 3.5 calls 15 s apart by default: four sleeps of 15000, none after the fifth or the 3.1 call', async () => {
        const h = harness({ 'gemini-3.5-flash-lite': [200], 'gemini-3.1-flash-lite': [503] });
        const slept: number[] = [];
        const r = await probeModels({ alive: h.alive, sleep: async (ms: number) => { slept.push(ms); }, log: h.log });
        expect(r).toEqual({ ready: true });
        expect(slept).toEqual([15000, 15000, 15000, 15000]);
    });
    it('3.1 network error is a warning, not a failure', async () => {
        const h = harness({ 'gemini-3.5-flash-lite': [200], 'gemini-3.1-flash-lite': ['ERR fetch failed'] });
        expect(await run(h)).toEqual({ ready: true });
        expect(h.logs).toContain('WARN  gemini-3.1-flash-lite HTTP ERR fetch failed (not required)');
    });
});

describe('interview60 preflight model rows', () => {
    it('3.5 ok, 3.1 503 -> required row passes; 3.1 is a warn that is not a required row', () => {
        const r = modelRows(503, 200);
        expect(r.required).toEqual({ label: 'gemini-3.5-flash-lite answering', good: true, detail: 'HTTP 200' });
        expect(r.warn).toBe('gemini-3.1-flash-lite HTTP 503 (not required)');
    });
    it('3.1 429 -> warn, required row still passes', () => {
        const r = modelRows(429, 200);
        expect(r.required.good).toBe(true);
        expect(r.warn).toBe('gemini-3.1-flash-lite HTTP 429 (not required)');
    });
    it('3.5 503 -> required row fails', () => {
        const r = modelRows(200, 503);
        expect(r.required).toEqual({ label: 'gemini-3.5-flash-lite answering', good: false, detail: 'HTTP 503' });
        expect(r.warn).toBeNull();
    });
    it('both ok -> pass, no warn', () => {
        const r = modelRows(200, 200);
        expect(r.required.good).toBe(true);
        expect(r.warn).toBeNull();
    });
});
