import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** main.ts has no unit harness, so the recorder's wiring is pinned on the source text (like main.bundle1Wiring.test.ts). */
const src = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8');

describe('main.ts: interview recorder wiring', () => {
    it('preserves a crashed meeting\'s log before the debug log is renamed', () => {
        const preserve = src.indexOf('preserveCrashLogs(root, logFile)');
        const rename = src.indexOf('fs.renameSync(logFile, prev)');
        expect(preserve).toBeGreaterThan(0);
        expect(rename).toBeGreaterThan(preserve);
    });
    it('gives the archive the setup: switches, models, STT, devices and whether the build is older than HEAD', () => {
        expect(src).toContain('setup: () => this.archiveSetup()');
        for (const part of ['readSwitches(process.env)', 'getCurrentModelId()', 'this.routerModel.model', 'resolveSttProvider(', 'AudioDevices.getOutputDevices()', 'buildOlderThanHead']) {
            expect(src.slice(src.indexOf('private archiveSetup('))).toContain(part);
        }
        expect(src).toContain('this._lastRequestedOutputDeviceId = outputDeviceId || undefined;');
    });
});
