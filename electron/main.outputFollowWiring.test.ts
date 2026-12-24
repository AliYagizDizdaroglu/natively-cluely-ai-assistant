import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** main.ts has no unit harness, so the output-follow wiring is pinned on the source text (like main.bundle1Wiring.test.ts). */
const read = (f: string) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const src = read('main.ts');
const between = (from: string, to: string) => {
    const a = src.indexOf(from);
    expect(a).toBeGreaterThan(0);
    return src.slice(a, src.indexOf(to, a + from.length));
};

describe('main.ts: the capture follows the output device', () => {
    it('arms after the meeting\'s capture has started and disarms first thing on Stop and on a new start', () => {
        expect(between('public async startMeeting', 'Live Mode (optional)')).toMatch(/this\.systemAudioCapture\?\.start\(\);\s+this\.googleSTT\?\.start\(\);\s+this\.outputFollow\.arm\(\);/);
        expect(between('public async endMeeting', 'this.systemAudioCapture?.stop();')).toContain('this.outputFollow.disarm();');
        expect(between('public async startMeeting', 'ensureMacMicrophoneAccess')).toContain('this.outputFollow.disarm();');
    });
    it('one restart path: it closes an open voice segment and flushes the STT at the old rate', () => {
        const restart = between('private restartSystemCapture(', '\n  }');
        expect(restart).toContain('this.turn.speech(false, ');
        expect(restart).toContain('this.interviewerVad = null;');
        expect(restart).toMatch(/notifySpeechEnded\?\.\(\);[\s\S]*this\.systemAudioCapture\?\.restart\(\);/);
    });
    it('the error recovery uses it, not after the meeting has ended, and a device change spends none of its budget', () => {
        const recovery = between('private setupAudioRecoveryHandler(', 'private _micRecoveryInProgress');
        expect(recovery).toMatch(/if \(!this\.outputFollow\.isArmed\(\)\) return;[^\n]*(\s+\/\/[^\n]*)*\s+this\.restartSystemCapture\(\);/);
        expect(between('private outputFollow', '\n  });')).not.toContain('_systemAudioRecoveryAttempts');
    });
    it('the report reaches main from the overlay, the one window that lives as long as a meeting', () => {
        expect(read('ipcHandlers.ts')).toContain('safeHandle("audio:output-devices-changed"');
        expect(read('preload.ts')).toContain('ipcRenderer.invoke("audio:output-devices-changed", reason)');
        expect(read('../src/App.tsx')).toMatch(/if \(!isOverlayWindow[^\n]*\) return;\s+return watchOutputDevices\(/);
    });
});
