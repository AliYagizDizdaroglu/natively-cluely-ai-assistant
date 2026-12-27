import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/** main.ts has no unit harness, so the Deepgram repair and backup wiring is pinned on the source text (like main.bundle1Wiring.test.ts). */
const src = fs.readFileSync(path.join(__dirname, 'main.ts'), 'utf8');
const between = (from: string, to: string) => {
    const a = src.indexOf(from);
    expect(a, from).toBeGreaterThan(0);
    const b = src.indexOf(to, a + from.length);
    expect(b, to).toBeGreaterThan(a);
    return src.slice(a, b);
};

describe('main.ts: Deepgram repairs', () => {
    it('a refusal is fatal at once, like an auth error', () => {
        expect(between("stt.on('error'", 'const isQuotaError')).toMatch(/\|\| \(err as any\)\.refused === true/);
    });
    it('a close reports reconnecting, never over a failed state', () => {
        const h = between(".on('reconnecting', () => {", '});');
        expect(h).toContain("if (_lastState === 'failed') return;");
        expect(h).toContain("state: 'reconnecting'");
    });
    it('leaving Auto mode ends the voice segment the detector will never close', () => {
        expect(between('public setLiveMode', 'if (next === \'off\')')).toContain("if (next !== 'auto') this.googleSTT?.notifyVoice?.(false);");
    });
});

describe('main.ts: the backup (4 Live\'s words when Deepgram misses)', () => {
    const create = between('private createSTTProvider', 'private setupSystemAudioPipeline');

    it('exists only for the interviewer on Deepgram, and NATIVELY_STT_BACKUP=0 removes it', () => {
        expect(create).toContain("speaker === 'interviewer' && stt instanceof DeepgramStreamingSTT && process.env.NATIVELY_STT_BACKUP !== '0'");
        expect(create).toContain('if (speaker === \'interviewer\') { this.sttBackup?.reset(); this.sttBackup = backup; }');
    });
    it('4 Live\'s words and held finals enter through the handler Deepgram\'s finals use', () => {
        expect(create).toContain('deliver: (segment) => onTranscript(segment),');
        expect(create).toContain('if (segment.isFinal && backup?.final(segment)) return;');
        expect(create).toContain('onTranscript(segment);');
    });
    it('listens to 4 Live\'s raw words, only while the interviewer STT channel is on', () => {
        const start = between('private startRouterSession', 'private stopRouterSession');
        expect(start).toContain("s.on('heard', (e: { text: string }) => { if (this.isMeetingActive && this.sttChannel.isEnabled()) this.sttBackup?.heard(e.text); });");
        expect(start).toContain('this.sttBackup?.liveUp(this.sttBackupLiveUp);');
        expect(start).toContain('e.up && this.routerModel.model === ROUTER4_MODEL');
    });
    it('gets the detector\'s voice edges, both where they happen', () => {
        expect(between('private onInterviewerAudio', 'private turnTick')).toContain('this.sttBackup?.voice(u.speaking, u.at);');
        expect(between('private restartSystemCapture(', '\n  }')).toContain('this.sttBackup?.voice(false, at);');
    });
    it('releases held finals on a mode change and drops everything at meeting end, before the router stops', () => {
        expect(between('public setLiveMode', "if (next === 'off')")).toContain("if (next !== 'auto') this.sttBackup?.flush();");
        expect(between('public async endMeeting', 'this.stopRouterSession();')).toMatch(/this\.sttBackup\?\.flush\(\);[^\n]*\s+this\.sttBackup\?\.reset\(\);/);
    });
    it('one log line per takeover: reason and counts, no text', () => {
        expect(create).toContain('console.log(`[SttBackup] takeover reason=${t.reason} dg_words=${t.dgWords} live_words=${t.liveWords} added_words=${t.addedWords}`)');
    });
    it('the line travels on stt-status', () => {
        expect(create).toMatch(/note: s\?\.note/);
        expect(create).toContain('const b = speaker === \'interviewer\' ? backup?.status() : null;');
    });
});

describe('renderer: the line reaches the card', () => {
    const ui = fs.readFileSync(path.join(__dirname, '../src/components/NativelyInterface.tsx'), 'utf8');
    it('every interviewer status replaces the note, and the transcript bar gets it', () => {
        expect(ui).toContain("setSttInterviewerNote(data.note ?? '');");
        expect(ui).toContain('note: sttInterviewerNote,');
    });
});

describe('main.ts: the Deepgram fault drill', () => {
    it('stt-* go to the interviewer\'s Deepgram, else say skipped', () => {
        const arm = between('private armFaultDrill', 'private clearFaultDrill');
        expect(arm).toContain("if (f.kind.startsWith('stt-')) {");
        expect(arm).toContain('if (this.googleSTT instanceof DeepgramStreamingSTT) this.googleSTT.drill(f.kind as SttDrillKind);');
        expect(arm).toContain('console.log(`[Drill] ${f.kind} skipped: the interviewer STT is not Deepgram`)');
    });
});

describe('main.ts: after the review', () => {
    it('tells the backup whether 4 Live is expected, at creation and on a mode change', () => {
        expect(src).toContain("private backupExpected(): boolean { return this.liveMode !== 'off' && this.routerEnabled && this.routerModel.model === ROUTER4_MODEL; }");
        expect(between('private createSTTProvider', 'private setupSystemAudioPipeline')).toContain('backup.expect(this.backupExpected());');
        expect(between('public setLiveMode', 'public getLiveMode')).toContain('this.sttBackup?.expect(this.backupExpected());');
    });
    it('a tail of the backup is marked as a continuation for the turn', () => {
        expect(src).toContain('this.turn.final(segment.text, at, prov, segment.continues)');
    });
    it('Version 2: an assumed stop and the voice that resumes reach the backup, as they reach Deepgram', () => {
        expect(between('private onAssumedStop(', '\n  }')).toContain('this.sttBackup?.voice(false, at);');
        expect(between('private onSpotterResume(', '\n  }')).toContain('this.sttBackup?.voice(true, at);');
    });
    it('Version 2: a silent socket reaches the spotter, unless NATIVELY_STT_MUTE_RESUME=0', () => {
        expect(between('private createSTTProvider', 'private setupSystemAudioPipeline')).toContain("onMute: () => { if (process.env.NATIVELY_STT_MUTE_RESUME !== '0') this.spotter?.sttMuted(); },");
    });
    it('Version 2: the backup gets the detector edge even when the spotter keeps it from the turn machine', () => {
        const body = between('private onInterviewerAudio', 'private turnTick');
        const at = body.indexOf('this.sttBackup?.voice(u.speaking, u.at);');
        expect(at).toBeGreaterThan(-1);
        expect(body.indexOf('if (!this.spotVoice(u.speaking, u.at)) return;')).toBeGreaterThan(at);
    });
});
