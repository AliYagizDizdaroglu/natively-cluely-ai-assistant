import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { EventEmitter } from 'node:events';

/** main.ts has no unit harness, so the mic recovery's wiring is pinned on the source text (like main.outputFollowWiring.test.ts). */
const src = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8').replace(/\r\n/g, '\n');
const between = (from: string, to: string) => {
    const a = src.indexOf(from);
    expect(a).toBeGreaterThan(0);
    const b = src.indexOf(to, a + from.length);
    expect(b).toBeGreaterThan(a);
    return src.slice(a, b);
};

/**
 * A method of AppState, compiled from main.ts and run against the names it reads from the module, so these cases test
 * behaviour, not text.
 */
function method(signature: string, scope: Record<string, unknown>): (...args: any[]) => any {
    const body = between(signature, '\n  }\n') + '\n  }\n';
    const js = ts.transpileModule(`class Host {\n  ${body}}`, { compilerOptions: { target: ts.ScriptTarget.ES2020 } }).outputText;
    const name = /(\w+)\(/.exec(signature)![1];
    return new Function(...Object.keys(scope), `${js}\nreturn Host.prototype.${name};`)(...Object.values(scope));
}
class FakeMic extends EventEmitter {
    start = vi.fn();
    destroy = vi.fn();
}
const quiet = { log: () => {}, warn: () => {}, error: () => {} };

describe('main.ts: the reopened microphone, run', () => {
    it('records: its chunks reach the archive and the recovery clock, and it is started', () => {
        const old = new FakeMic();
        const host: any = {
            microphoneCapture: old, _lastRequestedInputDeviceId: undefined,
            archiveAudio: vi.fn(), micRecovery: { chunk: vi.fn(), failed: vi.fn() }, interviewArchive: { markGap: vi.fn() },
        };
        const scope = { MicrophoneCapture: FakeMic, process: { platform: 'win32' }, systemPreferences: {}, console: quiet };
        host.setupMicRecoveryHandler = method('private setupMicRecoveryHandler(', scope);
        method('private reopenMicrophone(', scope).call(host);
        const chunk = Buffer.alloc(4, 1);
        host.microphoneCapture.emit('data', chunk);
        expect(host.microphoneCapture).not.toBe(old);
        expect(old.destroy).toHaveBeenCalled();
        expect(host.microphoneCapture.start).toHaveBeenCalled();
        expect(host.archiveAudio).toHaveBeenCalledWith('me', chunk);
        expect(host.micRecovery.chunk).toHaveBeenCalledTimes(1);
        expect(host.interviewArchive.markGap).toHaveBeenCalledWith('me');
    });
});

describe('main.ts: a silent microphone is reopened', () => {
    it('arms after reconfigureAudio and before the mic starts; disarms first thing on Stop and on a new start', () => {
        expect(between('public async startMeeting', 'Start JIT RAG')).toMatch(/await this\.reconfigureAudio\([\s\S]*this\.micRecovery\.arm\(\);[^\n]*\s+this\.microphoneCapture\?\.start\(\);/);
        expect(between('public async endMeeting', 'this.microphoneCapture?.stop();')).toContain('this.micRecovery.disarm();');
        expect(between('public async startMeeting', 'ensureMacMicrophoneAccess')).toContain('this.micRecovery.disarm();');
    });
    it('a new meeting stops an audio test left running, which would hold the recovery off', () => {
        expect(between('public async startMeeting', 'ensureMacMicrophoneAccess')).toContain('this.stopAudioTest();');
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
