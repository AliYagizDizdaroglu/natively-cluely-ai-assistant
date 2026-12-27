// R1 L6: a screenshot used for an answer is copied into the open recording, and travels with it.
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { InterviewArchive } from './InterviewArchive';
import { answerContext, noteAnswerImages, setPromptArchiveSink } from '../llm/promptCapture';

afterEach(() => { setPromptArchiveSink(null); vi.restoreAllMocks(); });

describe('screenshots in the recording folder', () => {
    it('copies the file and logs its name beside the turn; nothing when no recording is open', async () => {
        const logs: string[] = [];
        vi.spyOn(console, 'log').mockImplementation((...a) => { logs.push(a.join(' ')); });
        vi.spyOn(console, 'error').mockImplementation((...a) => { logs.push(a.join(' ')); });
        const work = fs.mkdtempSync(path.join(os.tmpdir(), 'ashot-'));
        const shot = path.join(work, 'abc.png');
        fs.writeFileSync(shot, 'synthetic');
        const root = path.join(work, 'interviews');
        const a = new InterviewArchive({
            root, recording: true, modeReason: 'test', debugLogPath: path.join(work, 'd.log'), diagLogPath: path.join(work, 'v.log'),
            readMeeting: () => ({ ok: false, reason: 'no row' }), integrity: () => 'ok', appInfo: { commit: 'c', distBuiltAt: null },
            now: () => 1000, openStream: (f) => fs.createWriteStream(f) as any,
        });
        noteAnswerImages([shot]);                       // not recording: ignored
        a.started('m1', 1000);
        answerContext.run({ turn: 9 }, () => noteAnswerImages([shot]));
        await a.whenIdle();
        expect(fs.readFileSync(path.join(root, '.staging', 'm1', 'screenshots', 'abc.png'), 'utf8')).toBe('synthetic');
        expect(logs.filter((l) => l.startsWith('[Archive] screenshot '))).toEqual(['[Archive] screenshot meeting=m1 turn=9 file=abc.png']);
        noteAnswerImages([path.join(work, 'gone.png')]);   // a deleted file: a log line, no throw
        await a.whenIdle();
        expect(logs.some((l) => l.includes('step=screenshot'))).toBe(true);
        a.discarded('m1');
        await a.whenIdle();
        fs.rmSync(work, { recursive: true, force: true });
    });
});
