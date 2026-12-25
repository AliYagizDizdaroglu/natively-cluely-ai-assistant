import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Version 2 T2: the version is chosen at start-up and shown; main.ts has no unit harness, so the wiring is pinned on the
 * source text (like main.liveModeLaunch.test.ts). The choice itself is tested in services/pipelineVersion.test.ts.
 */
const src = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const between = (from: string, to: string): string => {
    const a = src.indexOf(from), b = src.indexOf(to, a + 1);
    return a < 0 || b < 0 ? '' : src.slice(a, b);
};

describe('main.ts: pipeline version', () => {
    it('is resolved inside the start-up try that refuses a bad value', () => {
        const block = between("console.log(describeVerbalHedgeAtStartup())", "console.error(`[Main] ${(e as Error).message} — refusing to start`)");
        expect(block).toContain('console.log(describePipeline(readPipelineChoice(router.model)))');
    });
    it('reads the switches with their own readers', () => {
        const reader = between('function readPipelineChoice(', '\n}\n');
        expect(reader).toContain("resolvePipelineVersion(process.env.NATIVELY_PIPELINE, SettingsManager.getInstance().get('pipelineVersion'), {");
        expect(reader).toContain("routerOn: process.env.NATIVELY_LIVE_ROUTER !== '0',");
        expect(reader).toContain('toolModeRouter: routerModel === ROUTER4_MODEL,');
        expect(reader).toContain('reviveOn: turnReviveEnabled(),');
    });
    it('a saved value never throws by itself: only the environment reaches a throw (no other check of it in main)', () => {
        expect(src.match(/get\('pipelineVersion'\)/g)).toHaveLength(1);
    });
    it('AppState holds the choice; set saves, resolves again and broadcasts what was resolved', () => {
        expect(src).toContain('this.pipeline = readPipelineChoice(this.routerModel.model);');
        expect(between('public getPipelineStatus()', '\n  }\n')).toContain('return { ...this.pipeline };');
        const set = between('public setPipelineVersion(v: PipelineVersion)', '\n  }\n');
        const save = set.indexOf("SettingsManager.getInstance().set('pipelineVersion', v);");
        const resolve = set.indexOf('this.pipeline = readPipelineChoice(this.routerModel.model);');
        const send = set.indexOf("this.broadcast('pipeline-status', this.getPipelineStatus());");
        expect(save).toBeGreaterThan(-1);
        expect(resolve).toBeGreaterThan(save);
        expect(send).toBeGreaterThan(resolve);
        expect(set).toContain('return this.getPipelineStatus();');
    });
    it('the setup info carries the version', () => {
        expect(between('private archiveSetup()', '\n  }\n')).toContain('pipelineVersion: this.pipeline.version,');
    });
});
