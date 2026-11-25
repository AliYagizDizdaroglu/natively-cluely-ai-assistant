// T21 (SPEC-qwen-fallback): the flag parser, the startup lines, the shadow rule, and the constants with their provenance.
import { describe, it, expect } from 'vitest';
import {
    QWEN_FALLBACK_ENV, QWEN_FIRST_TOKEN_MS, QWEN_STALL_MS, QWEN_WARMUP_TIMEOUT_MS,
    qwenFallbackEnabled, qwenFallbackModel, qwenStallMs, qwenBreakerN, qwenBreakerMin, describeQwenFallbackAtStartup, qwenTried,
} from './qwenFallback';
import { qwenShadowEnabled, QWEN_SHADOW_DEFAULT_MODEL, QWEN_SHADOW_ENV } from './qwenShadow';

describe('qwenFallbackEnabled (T21)', () => {
    it("is on only for exactly '1'; unset and empty are off", () => {
        expect(qwenFallbackEnabled({})).toBe(false);
        expect(qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: '' })).toBe(false);
        expect(qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: '  ' })).toBe(false);
        expect(qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: '1' })).toBe(true);
    });
    it('refuses anything else, naming the variable', () => {
        for (const bad of ['yes', '0', 'true', '2', 'on']) {
            expect(() => qwenFallbackEnabled({ [QWEN_FALLBACK_ENV]: bad })).toThrow(/NATIVELY_QWEN_FALLBACK/);
        }
    });
    it('the env name is the one the shadow file spells out (the two modules do not import each other)', () => {
        expect(QWEN_FALLBACK_ENV).toBe('NATIVELY_QWEN_FALLBACK');
    });
});

describe('the shadow rule (T21)', () => {
    it('qwenShadowEnabled is false when the fallback flag is 1, even with the shadow flag on', () => {
        expect(qwenShadowEnabled({ [QWEN_SHADOW_ENV]: '1' })).toBe(true);
        expect(qwenShadowEnabled({ [QWEN_SHADOW_ENV]: '1', NATIVELY_QWEN_FALLBACK: '1' })).toBe(false);
        expect(qwenShadowEnabled({ NATIVELY_QWEN_FALLBACK: '1' })).toBe(false);
    });
    it('the shadow stays as it was with the fallback unset or empty', () => {
        expect(qwenShadowEnabled({ [QWEN_SHADOW_ENV]: '1', NATIVELY_QWEN_FALLBACK: '' })).toBe(true);
        expect(qwenShadowEnabled({})).toBe(false);
    });
});

describe('describeQwenFallbackAtStartup (T21)', () => {
    it('off: one line', () => {
        expect(describeQwenFallbackAtStartup({})).toEqual(['[Main] qwen fallback: off']);
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '' })).toEqual(['[Main] qwen fallback: off']);
    });
    it('on: the line with every constant, then the shadow-disabled line (also when the shadow flag is empty)', () => {
        const lines = describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1' });
        expect(lines).toEqual([
            `[Main] qwen fallback: on model=${QWEN_SHADOW_DEFAULT_MODEL} stall=10000 first-token=8333 breaker=3/10min`,
            '[Main] qwen shadow: disabled (NATIVELY_QWEN_FALLBACK=1)',
        ]);
        expect(describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1', [QWEN_SHADOW_ENV]: '1' })).toEqual(lines);
    });
    it('on with overrides: they show in the line', () => {
        const [line] = describeQwenFallbackAtStartup({
            [QWEN_FALLBACK_ENV]: '1', NATIVELY_QWEN_FALLBACK_MODEL: 'other:tag', NATIVELY_QWEN_STALL_MS: '12000',
            NATIVELY_QWEN_BREAKER_N: '2', NATIVELY_QWEN_BREAKER_MIN: '3',
        });
        expect(line).toBe('[Main] qwen fallback: on model=other:tag stall=12000 first-token=8333 breaker=2/3min');
    });
    it("a bad flag throws (the caller refuses to start); a junk override is read only when the flag is on", () => {
        expect(() => describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: 'yes' })).toThrow(/NATIVELY_QWEN_FALLBACK/);
        expect(() => describeQwenFallbackAtStartup({ [QWEN_FALLBACK_ENV]: '1', NATIVELY_QWEN_STALL_MS: 'soon' })).toThrow(/NATIVELY_QWEN_STALL_MS/);
        expect(describeQwenFallbackAtStartup({ NATIVELY_QWEN_STALL_MS: 'soon' })).toEqual(['[Main] qwen fallback: off']);
    });
});

describe('constants and overrides', () => {
    it('carry the spike and spec values', () => {
        expect(QWEN_FIRST_TOKEN_MS).toBe(8333);   // spike SP2: max first token after an abort 7333 ms + 1 s
        expect(QWEN_STALL_MS).toBe(10000);
        expect(QWEN_WARMUP_TIMEOUT_MS).toBe(240000);   // spike SP1: an uncached cold load took 228 s
        expect(qwenStallMs({})).toBe(10000);
        expect(qwenBreakerN({})).toBe(3);
        expect(qwenBreakerMin({})).toBe(10);
        expect(qwenFallbackModel({})).toBe(QWEN_SHADOW_DEFAULT_MODEL);
    });
    it('overrides are positive whole numbers or refused', () => {
        expect(qwenStallMs({ NATIVELY_QWEN_STALL_MS: '15000' })).toBe(15000);
        for (const bad of ['0', '-5', '1.5', 'abc']) {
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
