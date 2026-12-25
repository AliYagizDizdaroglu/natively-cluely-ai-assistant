import { describe, it, expect } from 'vitest';
import { resolvePipelineVersion, describePipeline, type PipelineCan, type PipelineChoice, type PipelineFallback } from './pipelineVersion';

const ALL: PipelineCan = { routerOn: true, toolModeRouter: true, reviveOn: true };
const CANNOT: Array<[PipelineFallback, PipelineCan]> = [
    ['router-off', { ...ALL, routerOn: false }],
    ['router-model', { ...ALL, toolModeRouter: false }],
    ['revive-off', { ...ALL, reviveOn: false }],
];
const CANS: Array<[PipelineFallback | undefined, PipelineCan]> = [[undefined, ALL], ...CANNOT];
const SAVED: unknown[] = [undefined, 1, 2, '2', 'junk', null];

describe('resolvePipelineVersion', () => {
    for (const env of [undefined, '']) {
        for (const [reason, can] of CANS) {
            for (const saved of SAVED) {
                it(`env ${JSON.stringify(env)}, saved ${JSON.stringify(saved)}, cannot=${reason ?? '-'}`, () => {
                    const want: PipelineChoice = saved === undefined ? { version: 1, source: 'default' }
                        : saved === 1 ? { version: 1, source: 'setting' }
                        : saved !== 2 ? { version: 1, source: 'setting', fallback: 'saved-invalid' }
                        : reason ? { version: 1, source: 'setting', fallback: reason }
                        : { version: 2, source: 'setting' };
                    expect(resolvePipelineVersion(env, saved, can)).toStrictEqual(want);
                });
            }
        }
    }

    for (const [reason, can] of CANS) {
        for (const saved of SAVED) {
            it(`env 1 wins over saved ${JSON.stringify(saved)}, cannot=${reason ?? '-'}`, () => {
                expect(resolvePipelineVersion('1', saved, can)).toStrictEqual({ version: 1, source: 'env' });
            });
            it(`env 2 with saved ${JSON.stringify(saved)}, cannot=${reason ?? '-'}`, () => {
                if (!reason) expect(resolvePipelineVersion('2', saved, can)).toStrictEqual({ version: 2, source: 'env' });
                else expect(() => resolvePipelineVersion('2', saved, can)).toThrow(new RegExp(`NATIVELY_PIPELINE=2.*${reason}`));
            });
            it(`junk env throws, saved ${JSON.stringify(saved)}, cannot=${reason ?? '-'}`, () => {
                expect(() => resolvePipelineVersion('3', saved, can)).toThrow(/NATIVELY_PIPELINE="3"/);
                expect(() => resolvePipelineVersion(' 2', saved, can)).toThrow(/NATIVELY_PIPELINE/);
            });
        }
    }

    it('names the reasons in the order router-off, router-model, revive-off', () => {
        const fb = (can: PipelineCan) => resolvePipelineVersion(undefined, 2, can).fallback;
        expect(fb({ routerOn: false, toolModeRouter: false, reviveOn: false })).toBe('router-off');
        expect(fb({ routerOn: true, toolModeRouter: false, reviveOn: false })).toBe('router-model');
    });
});

describe('describePipeline', () => {
    it('writes the version and where it came from', () => {
        expect(describePipeline({ version: 2, source: 'env' })).toBe('[Main] pipeline version: 2 (env)');
        expect(describePipeline({ version: 1, source: 'default' })).toBe('[Main] pipeline version: 1 (default)');
    });
    it('adds the fallback when there is one', () => {
        expect(describePipeline({ version: 1, source: 'setting', fallback: 'revive-off' })).toBe('[Main] pipeline version: 1 (setting) fallback=revive-off');
    });
});
