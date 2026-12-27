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

describe('the recording state reaches the overlay', () => {
    const read = (f: string) => fs.readFileSync(path.join(__dirname, f), 'utf8');
    it('main broadcasts changes and answers a renderer that (re)loads', () => {
        expect(src).toContain("onStatus: status => this.broadcast('archive-status', status)");
        expect(read('ipcHandlers.ts')).toContain('safeHandle("archive:get-status"');
        const preload = read('preload.ts');
        expect(preload).toContain('ipcRenderer.invoke("archive:get-status")');
        expect(preload).toContain('ipcRenderer.on("archive-status"');
    });
    it('the dot is in the TopPill', () => {
        expect(read('../src/components/ui/TopPill.tsx')).toContain('<ArchiveDot onClick={onLogoClick} />');
    });
});

describe('main.ts: what the recorder is told', () => {
    const between = (from: string, to: string) => src.slice(src.indexOf(from), src.indexOf(to, src.indexOf(from)));
    it('capture errors, exhausted recovery and a failed pipeline start reach the dot', () => {
        expect(between('private setupAudioRecoveryHandler(', 'RecoveryInProgress ||')).toContain("captureError('interviewer', err.message)");
        expect(between('private setupMicRecoveryHandler(', '\n  }')).toContain("captureError('me', err.message)");
        expect(between('private micRecovery = new MicRecovery(', '\n  });')).toContain("captureError('me', ");
        const start = between('Error initializing audio pipeline', '}, 0);');
        expect(start).toContain("captureError('interviewer'");
        expect(start).toContain("captureError('me'");
        expect(between('Failed to initialize SystemAudioCapture (Default)', '});')).toContain("captureError('interviewer'");
        expect(between('Failed to initialize MicrophoneCapture (Default)', '});')).toContain("captureError('me'");
    });
    it('reads the build once, at construction, not at every setup', () => {
        expect(src.match(/readBuildInfo\(/g)).toHaveLength(1);
        expect(between('private archiveSetup(', 'buildOlderThanHead')).not.toMatch(/readHeadMovedAt|readDistBuiltAt|readBuildInfo/);
    });
    it('knows the requested devices before the first setup, and times the device listing', () => {
        expect(between('public async startMeeting', 'startMeetingAutosave()')).toContain('this._lastRequestedOutputDeviceId = metadata.audio.outputDeviceId || undefined;');
        expect(between('private archiveSetup(', 'return {')).toMatch(/device listing took .*ms/);
    });
});
