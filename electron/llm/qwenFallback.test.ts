// T21 (SPEC-qwen-fallback): the flag parser, the startup lines, the shadow rule, and the constants with their provenance.
import { describe, it, expect, vi } from 'vitest';
import {
    QWEN_FALLBACK_ENV, QWEN_FIRST_TOKEN_MS, QWEN_START_MS, QWEN_STALL_MS, QWEN_WARMUP_TIMEOUT_MS,
    qwenFallbackEnabled, qwenFallbackModel, qwenStartMs, qwenStallMs, qwenBreakerN, qwenBreakerMin, describeQwenFallbackAtStartup, qwenTried,
    QWEN_EARLY_READ_ENV, QWEN_EARLY_READ_DELAY_MS, QWEN_EARLY_READ_TIMEOUT_MS, QWEN_TOTAL_MS, qwenEarlyReadEnabled,
} from './qwenFallback';
import { qwenShadowEnabled, QWEN_SHADOW_DEFAULT_MODEL, QWEN_SHADOW_ENV } from './qwenShadow';

describe('qwenFallbackEnabled (T21, default ON 2026-11-30)', () => {
    it("is on for unset, empty, whitespace and '1'; off only for exactly '0'", () => {
        expect(qwenFallbackEnabled({})).toBe(true);
        expect(qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: '' })).toBe(true);
        expect(qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: '  ' })).toBe(true);
        expect(qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: '1' })).toBe(true);
        expect(qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: ' 1 ' })).toBe(true);
        expect(qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: '0' })).toBe(false);
        expect(qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: ' 0 ' })).toBe(false);
    });
    it('refuses anything else, naming the variable and the two valid spellings', () => {
        for (const bad of ['yes', 'true', '2', 'on', 'off', 'false']) {
            expect(() => qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: bad })).toThrow(/NATIVELY_QWEN_FALLBACK.*"1".*"0"/);
        }
    });
    it('the env name is the one the shadow file spells out (the two modules do not import each other)', () => {
        expect(QWEN_FALLBACK_ENV).toBe('NATIVELY_QWEN_FALLBACK');
    });
});

describe('the shadow rule (T21)', () => {
    it('qwenShadowEnabled runs only with the fallback explicitly off', () => {
        expect(qwenShadowEnabled({ [QWEN_SHADOW_ENV]: '1', NATIVELY_QWEN_FALLBACK: '0' })).toBe(true);
        expect(qwenShadowEnabled({ [QWEN_SHADOW_ENV]: '1' })).toBe(false);
        expect(qwenShadowEnabled({ [QWEN_SHADOW_ENV]: '1', NATIVELY_QWEN_FALLBACK: '' })).toBe(false);
        expect(qwenShadowEnabled({ [QWEN_SHADOW_ENV]: '1', NATIVELY_QWEN_FALLBACK: '1' })).toBe(false);
        expect(qwenShadowEnabled({ NATIVELY_QWEN_FALLBACK: '0' })).toBe(false);
        expect(qwenShadowEnabled({})).toBe(false);
    });
    it('a bad fallback value does not throw in the shadow check (startup validation throws elsewhere)', () => {
        expect(() => qwenShadowEnabled({ [QWEN_SHADOW_ENV]: '1', NATIVELY_QWEN_FALLBACK: 'yes' })).not.toThrow();
        expect(qwenShadowEnabled({ [QWEN_SHADOW_ENV]: '1', NATIVELY_QWEN_FALLBACK: 'yes' })).toBe(false);
    });
    it('the two modules agree: shadow is the exact complement of the fallback for unset, empty, 1, 0', () => {
        for (const v of [undefined, '', '1', '0']) {
            const env: NodeJS.ProcessEnv = { [QWEN_SHADOW_ENV]: '1' };
            if (v !== undefined) env[QWEN_FALLBACK_ENV] = v;
            expect(qwenShadowEnabled(env)).toBe(!qwenFallbackEnabled(env));
        }
    });
});

describe('describeQwenFallbackAtStartup (T21)', () => {
    it("off ('0'): one line", () => {
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '0' })).toEqual(['[Main] qwen fallback: off']);
    });
    it('unset or empty is on, and the lines say (default) instead of claiming =1', () => {
        const on = describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1' });
        const dflt = [
            `[Main] qwen fallback: on (default) model=${QWEN_SHADOW_DEFAULT_MODEL} start=6000 stall=10000 first-token=8333 breaker=3/10min`,
            '[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK (default))',
            '[Main] qwen early read: off (default)',
        ];
        expect(describeQwenFallbackAtStartup({})).toEqual(dflt);
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '' })).toEqual(dflt);
        expect(on.slice(0, 2).join(' ')).not.toMatch(/default/);   // an explicit '1' keeps today's text (the third, early-read line says "off (default)")
    });
    it('on: the line with every constant, then the shadow-disabled line (also when the shadow flag is empty)', () => {
        const lines = describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1' });
        expect(lines).toEqual([
            `[Main] qwen fallback: on model=${QWEN_SHADOW_DEFAULT_MODEL} start=6000 stall=10000 first-token=8333 breaker=3/10min`,
            '[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)',
            '[Main] qwen early read: off (default)',
        ]);
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1', [QWEN_SHADOW_ENV]: '1' })).toEqual(lines);
    });
    it('on with overrides: they show in the line', () => {
        const [line] = describeQwenFallbackAtStartup({
            [QWEN_FALLBACK_ENV]: '1', NATIVELY_QWEN_FALLBACK_MODEL: 'other:tag', NATIVELY_QWEN_STALL_MS: '12000',
            NATIVELY_QWEN_BREAKER_N: '2', NATIVELY_QWEN_BREAKER_MIN: '3',
        });
        expect(line).toBe('[Main] qwen fallback: on model=other:tag start=6000 stall=12000 first-token=8333 breaker=2/3min');
    });
    it('start after the stall mark is refused, naming both variables; start equal to the mark is fine', () => {
        const env = { [QWEN_FALLBACK_ENV]: '1' };
        expect(() => describeQwenFallbackAtStartup({ ...env, NATIVELY_QWEN_START_MS: '11000' })).toThrow(/NATIVELY_QWEN_START_MS.*NATIVELY_QWEN_STALL_MS/);
        expect(() => describeQwenFallbackAtStartup({ ...env, NATIVELY_QWEN_STALL_MS: '5000' })).toThrow(/NATIVELY_QWEN_START_MS.*NATIVELY_QWEN_STALL_MS/);
        expect(describeQwenFallbackAtStartup({ ...env, NATIVELY_QWEN_START_MS: '10000' })[0]).toContain('start=10000 stall=10000');
        expect(() => describeQwenFallbackAtStartup({ ...env, NATIVELY_QWEN_START_MS: 'soon' })).toThrow(/NATIVELY_QWEN_START_MS/);
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '0', NATIVELY_QWEN_START_MS: '99999' })).toEqual(['[Main] qwen fallback: off']);
    });
    it("a bad flag throws (the caller refuses to start); a junk override is read only when the flag is on", () => {
        expect(() => describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: 'yes' })).toThrow(/NATIVELY_QWEN_FALLBACK/);
        expect(() => describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1', NATIVELY_QWEN_STALL_MS: 'soon' })).toThrow(/NATIVELY_QWEN_STALL_MS/);
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '0', NATIVELY_QWEN_STALL_MS: 'soon' })).toEqual(['[Main] qwen fallback: off']);
    });
});

describe('constants and overrides', () => {
    it('carry the spike and spec values', () => {
        expect(QWEN_FIRST_TOKEN_MS).toBe(8333);   // spike SP2: max first token after an abort 7333 ms + 1 s
        expect(QWEN_START_MS).toBe(6000);
        expect(QWEN_STALL_MS).toBe(10000);
        expect(QWEN_WARMUP_TIMEOUT_MS).toBe(240000);   // spike SP1: an uncached cold load took 228 s
        expect(qwenStartMs({})).toBe(6000);
        expect(qwenStallMs({})).toBe(10000);
        expect(qwenBreakerN({})).toBe(3);
        expect(qwenBreakerMin({})).toBe(10);
        expect(qwenFallbackModel({})).toBe(QWEN_SHADOW_DEFAULT_MODEL);
    });
    it('overrides are positive whole numbers or refused', () => {
        expect(qwenStallMs({ NATIVELY_QWEN_STALL_MS: '15000' })).toBe(15000);
        expect(qwenStartMs({ NATIVELY_QWEN_START_MS: '4000' })).toBe(4000);
        for (const bad of ['0', '-5', '1.5', 'abc']) {
            expect(() => qwenStartMs({ NATIVELY_QWEN_START_MS: bad })).toThrow(/NATIVELY_QWEN_START_MS/);
            expect(() => qwenStallMs({ NATIVELY_QWEN_STALL_MS: bad })).toThrow(/NATIVELY_QWEN_STALL_MS/);
            expect(() => qwenBreakerN({ NATIVELY_QWEN_BREAKER_N: bad })).toThrow(/NATIVELY_QWEN_BREAKER_N/);
            expect(() => qwenBreakerMin({ NATIVELY_QWEN_BREAKER_MIN: bad })).toThrow(/NATIVELY_QWEN_BREAKER_MIN/);
        }
    });
    it('qwenTried is a WeakSet keyed by the answer signal', () => {
        const s = new AbortController().signal;
        expect(qwenTried.has(s)).toBe(false);
        qwenTried.add(s);
        expect(qwenTried.has(s)).toBe(true);
        expect(qwenTried.has(new AbortController().signal)).toBe(false);
    });
});

// er-1205 Task 2: the early-read flag, its constants, and its startup line.
describe('qwenEarlyReadEnabled (er-1205 SPEC 2.6, default OFF)', () => {
    it("is off for unset, empty, whitespace and '0' (also padded); on for '1' (also padded)", () => {
        for (const v of [undefined, '', '  ', '0', ' 0 ']) expect(qwenEarlyReadEnabled(v === undefined ? {} : { [QWEN_EARLY_READ_ENV]: v })).toBe(false);
        for (const v of ['1', ' 1 ']) expect(qwenEarlyReadEnabled({ [QWEN_EARLY_READ_ENV]: v })).toBe(true);
    });
    it('anything else throws, naming the variable and both accepted values (a typo must not fly silently)', () => {
        for (const v of ['yes', 'true', '2', 'on', 'off', 'false']) {
            expect(() => qwenEarlyReadEnabled({ [QWEN_EARLY_READ_ENV]: v })).toThrow(/NATIVELY_QWEN_EARLY_READ.*"1".*"0"/);
        }
    });
});

describe('the early-read constants (er-1205 SPEC 2.1, 2.3)', () => {
    it('the delay is 1000 ms and the timeout is QWEN_TOTAL_MS (60 s)', () => {
        expect(QWEN_EARLY_READ_DELAY_MS).toBe(1000);
        expect(QWEN_EARLY_READ_TIMEOUT_MS).toBe(QWEN_TOTAL_MS);
        expect(QWEN_EARLY_READ_TIMEOUT_MS).toBe(60_000);
    });
    it('no env variable moves either', async () => {
        const saved = { d: process.env.NATIVELY_QWEN_EARLY_READ_DELAY_MS, t: process.env.NATIVELY_QWEN_EARLY_READ_TIMEOUT_MS };
        process.env.NATIVELY_QWEN_EARLY_READ_DELAY_MS = '5';
        process.env.NATIVELY_QWEN_EARLY_READ_TIMEOUT_MS = '5';
        try {
            vi.resetModules();
            const fresh = await import('./qwenFallback');
            expect(fresh.QWEN_EARLY_READ_DELAY_MS).toBe(1000);
            expect(fresh.QWEN_EARLY_READ_TIMEOUT_MS).toBe(60_000);
        } finally {
            if (saved.d === undefined) delete process.env.NATIVELY_QWEN_EARLY_READ_DELAY_MS; else process.env.NATIVELY_QWEN_EARLY_READ_DELAY_MS = saved.d;
            if (saved.t === undefined) delete process.env.NATIVELY_QWEN_EARLY_READ_TIMEOUT_MS; else process.env.NATIVELY_QWEN_EARLY_READ_TIMEOUT_MS = saved.t;
        }
    });
});

describe('describeQwenFallbackAtStartup and the early-read flag (er-1205 SPEC 2.6)', () => {
    it("fallback '0': exactly the one line; a junk early flag still throws first", () => {
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '0', [QWEN_EARLY_READ_ENV]: '1' })).toEqual(['[Main] qwen fallback: off']);
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '0', [QWEN_EARLY_READ_ENV]: '0' })).toEqual(['[Main] qwen fallback: off']);
        expect(() => describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '0', [QWEN_EARLY_READ_ENV]: 'yes' })).toThrow(/NATIVELY_QWEN_EARLY_READ/);
        expect(() => describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1', [QWEN_EARLY_READ_ENV]: 'yes' })).toThrow(/NATIVELY_QWEN_EARLY_READ/);
    });
    it('fallback on: the third line in its three spellings', () => {
        const third = (v?: string) => describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1', ...(v === undefined ? {} : { [QWEN_EARLY_READ_ENV]: v }) })[2];
        expect(third()).toBe('[Main] qwen early read: off (default)');
        expect(third('')).toBe('[Main] qwen early read: off (default)');
        expect(third('1')).toBe('[Main] qwen early read: on (NATIVELY_QWEN_EARLY_READ=1)');
        expect(third('0')).toBe('[Main] qwen early read: off (NATIVELY_QWEN_EARLY_READ=0)');
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1' }).length).toBe(3);
    });
});
