import { describe, it, expect } from 'vitest';
import { readSwitches, SWITCH_NAMES } from './setupInfo';

describe('readSwitches', () => {
    it('takes only listed names that are set', () => {
        const env = { NATIVELY_LIVE_ROUTER: '1', NATIVELY_QWEN_FALLBACK: '0', NATIVELY_UNLISTED: 'x', PATH: 'p', GEMINI_API_KEY: 'k' };
        expect(readSwitches(env)).toEqual({ NATIVELY_LIVE_ROUTER: '1', NATIVELY_QWEN_FALLBACK: '0' });
    });
    it('refuses a name holding KEY, TOKEN or SECRET even when listed', () => {
        const names = ['NATIVELY_X_KEY', 'NATIVELY_TOKEN_X', 'NATIVELY_A_SECRET', 'NATIVELY_LIVE_ROUTER'];
        const env = Object.fromEntries(names.map((n) => [n, 'v']));
        expect(readSwitches(env, names)).toEqual({ NATIVELY_LIVE_ROUTER: 'v' });
    });
    it('the list is NATIVELY_* only and holds no URL', () => {
        expect(SWITCH_NAMES.length).toBeGreaterThan(20);
        for (const n of SWITCH_NAMES) {
            expect(n).toMatch(/^NATIVELY_/);
            expect(n).not.toMatch(/URL|KEY|SECRET/);
        }
    });
});

describe('the wide-instruction switch in the setup info', () => {
    it('NATIVELY_LIVE4_WIDE is listed', () => {
        expect(readSwitches({ NATIVELY_LIVE4_WIDE: '0' })).toEqual({ NATIVELY_LIVE4_WIDE: '0' });
    });
});

describe('the pipeline switch in the setup info', () => {
    it('NATIVELY_PIPELINE is listed, and a secret-like name is still refused', () => {
        expect(readSwitches({ NATIVELY_PIPELINE: '2', GEMINI_API_KEY: 'k' })).toEqual({ NATIVELY_PIPELINE: '2' });
        expect(readSwitches({ NATIVELY_PIPELINE_KEY: 'k' }, ['NATIVELY_PIPELINE_KEY'])).toEqual({});
    });
});
