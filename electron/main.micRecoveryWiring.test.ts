import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** main.ts has no unit harness, so the mic recovery's wiring is pinned on the source text (like main.outputFollowWiring.test.ts). */
const src = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const between = (from: string, to: string) => {
    const a = src.indexOf(from);
    expect(a).toBeGreaterThan(0);
    const b = src.indexOf(to, a + from.length);
    expect(b).toBeGreaterThan(a);
    return src.slice(a, b);
};

describe('main.ts: a silent microphone is reopened', () => {
    it('arms after reconfigureAudio and before the mic starts; disarms first thing on Stop and on a new start', () => {
        expect(between('public async startMeeting', 'Start JIT RAG')).toMatch(/await this\.reconfigureAudio\([\s\S]*this\.micRecovery\.arm\(\);[^\n]*\s+this\.microphoneCapture\?\.start\(\);/);
        expect(between('public async endMeeting', 'this.microphoneCapture?.stop();')).toContain('this.micRecovery.disarm();');
        expect(between('public async startMeeting', 'ensureMacMicrophoneAccess')).toContain('this.micRecovery.disarm();');
    });
    it('reconfigureAudio runs only there, so never while armed', () => {
        expect(src.match(/this\.reconfigureAudio\(/g)).toHaveLength(1);
    });
    it('every mic instance gets the one handler, which feeds the chunk clock and the errors', () => {
        expect(src.match(/this\.setupMicRecoveryHandler\(\);/g)).toHaveLength(4);
        const handler = between('private setupMicRecoveryHandler(', '\n  }');
        expect(handler).toContain("on('data', () => this.micRecovery.chunk());");
        expect(handler).toContain('this.micRecovery.failed(err.message);');
    });
    it('is held off by an audio test and outside a meeting', () => {
        expect(between('private micRecovery = new MicRecovery(', '\n  });')).toContain('blocked: () => !this.isMeetingActive || this._audioTestStarting || this.audioTestCapture !== null,');
    });
    it('one reopen path: permission asked about without a prompt, saved device then default, gap marked, started', () => {
        const reopen = between('private reopenMicrophone(', '\n  }');
        expect(reopen).toMatch(/getMediaAccessStatus\('microphone'\) !== 'granted'[\s\S]*destroy\(\)/);
        expect(reopen).not.toContain('askForMediaAccess');
        expect(reopen).toMatch(/new MicrophoneCapture\(this\._lastRequestedInputDeviceId\)[\s\S]*new MicrophoneCapture\(\)/);
        expect(reopen).toMatch(/markGap\('me'\)[\s\S]*this\.setupMicRecoveryHandler\(\);[^\n]*\s+this\.microphoneCapture\.start\(\);/);
        expect(reopen).not.toContain('createErr');   // the native message lists device names
    });
});
