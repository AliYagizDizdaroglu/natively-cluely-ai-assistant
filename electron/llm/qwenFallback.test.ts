// T21 (SPEC-qwen-fallback): the flag parser, the startup lines, the shadow rule, and the constants with their provenance.
import { describe, it, expect } from 'vitest';
import {
    QWEN_FALLBACK_ENV, QWEN_FIRST_TOKEN_MS, QWEN_START_MS, QWEN_STALL_MS, QWEN_WARMUP_TIMEOUT_MS,
    qwenFallbackEnabled, qwenFallbackModel, qwenStartMs, qwenStallMs, qwenBreakerN, qwenBreakerMin, describeQwenFallbackAtStartup, qwenTried,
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
        ];
        expect(describeQwenFallbackAtStartup({})).toEqual(dflt);
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '' })).toEqual(dflt);
        expect(on.join(' ')).not.toMatch(/default/);   // an explicit '1' keeps today's text
    });
    it('on: the line with every constant, then the shadow-disabled line (also when the shadow flag is empty)', () => {
        const lines = describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1' });
        expect(lines).toEqual([
            `[Main] qwen fallback: on model=${QWEN_SHADOW_DEFAULT_MODEL} start=6000 stall=10000 first-token=8333 breaker=3/10min`,
            '[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)',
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
