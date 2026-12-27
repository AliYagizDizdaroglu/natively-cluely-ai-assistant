import { describe, it, expect, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
// @ts-ignore — untyped ESM harness module
import { buildReplay } from './archiveReplay.mjs';
import { wavHeader } from '../../archive/wav';

const tmps: string[] = [];
const mkTmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'replay-')); tmps.push(d); return d; };
afterAll(() => { for (const d of tmps) fs.rmSync(d, { recursive: true, force: true }); });
const START = 1_800_000_000_000;

/** A synthetic archive: 20 s of 16 kHz audio with sound at 2-4 s, 4.5-5 s and 10-12 s. */
function archive(over: { closed?: boolean; wavSec?: number; noWav?: boolean; lines?: any[] } = {}): string {
    const dir = mkTmp();
    const sec = over.wavSec ?? 20;
    const data = Buffer.alloc(sec * 32_000);
    for (const [from, to] of [[2, 4], [4.5, 5], [10, 12]]) for (let i = from * 16000; i < to * 16000 && 2 * i < data.length; i++) data.writeInt16LE(1000, 2 * i);
    fs.mkdirSync(path.join(dir, 'audio'));
    if (!over.noWav) fs.writeFileSync(path.join(dir, 'audio', 'interviewer.wav'), Buffer.concat([wavHeader(data.length), data]));
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ schema: 1, meetingId: 'M1', startTimeMs: START, durationMs: 20_000, recordingClosed: over.closed ?? true }));
    const line = (speaker: string, ms: number, content: string) => ({ speaker, content, timestamp_ms: START + ms });
    fs.writeFileSync(path.join(dir, 'interview.json'), JSON.stringify({
        transcripts: over.lines ?? [line('interviewer', 3100, 'synthetic alpha'), line('assistant', 3200, 'an answer'), line('interviewer', 5300, 'synthetic beta?'), line('interviewer', 12_300, 'synthetic gamma?')],
    }));
    return dir;
}
const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8'));

describe('archiveReplay: an archived interview becomes a harness draft', () => {
    it('writes the wav to play, a timeline and a question draft, all marked as needing a hand check', () => {
        const dir = archive();
        const out = mkTmp();
        const r = buildReplay(dir, out);
        expect(r).toMatchObject({ items: 2, lines: 3, withoutAudio: 0 });
        expect(fs.readFileSync(path.join(out, 'replay.wav'))).toEqual(fs.readFileSync(path.join(dir, 'audio', 'interviewer.wav')));
        const t = read(path.join(out, 'interview60.timeline.json'));
        expect(t).toMatchObject({ draft: true, needsHandCheck: true, meetingId: 'M1' });
        expect(t.items).toEqual([
            { id: 'A01', level: 'replay', topic: 'replay', kind: 'spoken', q: 'synthetic alpha synthetic beta?', startSec: 2, clipSecs: 3, needsHandCheck: true },
            { id: 'A02', level: 'replay', topic: 'replay', kind: 'spoken', q: 'synthetic gamma?', startSec: 10, clipSecs: 2, needsHandCheck: true },
        ]);
        const draft = path.join(out, 'replay.questions.draft.mjs');
        expect(fs.readFileSync(draft, 'utf8')).toMatch(/^\/\/ DRAFT - NEEDS A HAND CHECK/);
        const INTERVIEW = JSON.parse(fs.readFileSync(draft, 'utf8').split('export const INTERVIEW = ')[1].replace(/;\s*$/, ''));
        expect(INTERVIEW).toEqual([
            { id: 'A01', level: 'replay', topic: 'replay', q: 'synthetic alpha synthetic beta?', gapMs: 5000 },
            { id: 'A02', level: 'replay', topic: 'replay', q: 'synthetic gamma?', gapMs: 8000 },
        ]);
    });

    it('a line with no sound near it is kept and counted', () => {
        const out = mkTmp();
        const r = buildReplay(archive({ lines: [{ speaker: 'interviewer', content: 'synthetic', timestamp_ms: START + 1000 }] }), out);
        expect(r.withoutAudio).toBe(1);
        expect(read(path.join(out, 'interview60.timeline.json')).items[0]).toMatchObject({ startSec: 1, clipSecs: 0, noAudio: true });
    });

    it('a line long after the last sound has no audio of its own', () => {
        const out = mkTmp();
        expect(buildReplay(archive({ lines: [{ speaker: 'interviewer', content: 'synthetic', timestamp_ms: START + 23_000 }] }), out).withoutAudio).toBe(1);
    });

    it('never overwrites a draft (it may hold hand corrections)', () => {
        for (const name of ['replay.wav', 'interview60.timeline.json', 'replay.questions.draft.mjs']) {
            const out = mkTmp();
            fs.writeFileSync(path.join(out, name), 'hand checked');
            expect(() => buildReplay(archive(), out)).toThrow(/already exists/);
            expect(fs.readdirSync(out)).toEqual([name]);
            expect(fs.readFileSync(path.join(out, name), 'utf8')).toBe('hand checked');
        }
    });

    it('refuses an output folder that OneDrive syncs', () => {
        for (const dir of ['OneDrive', 'OneDrive - Some Company']) {
            const out = path.join(mkTmp(), dir, 'Desktop', 'out');
            expect(() => buildReplay(archive(), out)).toThrow(/OneDrive/);
            expect(fs.existsSync(out)).toBe(false);
        }
    });

    it('--out without a folder is a usage error, not a folder called --force', () => {
        const script = path.join(__dirname, 'archiveReplay.mjs');
        const cwd = mkTmp();
        let failed: any;
        try { execFileSync(process.execPath, [script, archive(), '--out', '--force'], { stdio: 'pipe', cwd }); } catch (e) { failed = e; }
        expect(failed?.status).toBe(2);
        expect(String(failed.stderr)).toContain('usage');
        expect(fs.readdirSync(cwd)).toEqual([]);
    });

    it('refuses loudly: unclosed recording and short wav (unless forced), missing wav, no lines, output inside a repository', () => {
        expect(() => buildReplay(archive({ closed: false }), mkTmp())).toThrow(/not closed cleanly/);
        expect(buildReplay(archive({ closed: false }), mkTmp(), { force: true }).items).toBe(2);
        expect(() => buildReplay(archive({ wavSec: 8 }), mkTmp())).toThrow(/short/);
        expect(buildReplay(archive({ wavSec: 8 }), mkTmp(), { force: true }).items).toBeGreaterThan(0);
        expect(() => buildReplay(archive({ noWav: true }), mkTmp(), { force: true })).toThrow(/interviewer\.wav is missing/);
        expect(() => buildReplay(archive({ lines: [] }), mkTmp())).toThrow(/no interviewer transcript/);
        expect(() => buildReplay(mkTmp(), mkTmp())).toThrow(/manifest\.json/);
        expect(() => buildReplay(archive(), path.join(__dirname, 'replay-out'))).toThrow(/git repository/);
    });

    it('the command line exits 2 with the reason and prints no interview text', () => {
        const script = path.join(__dirname, 'archiveReplay.mjs');
        const ok = execFileSync(process.execPath, [script, archive(), '--out', mkTmp()], { encoding: 'utf8' });
        expect(ok).toContain('items=2');
        expect(ok).not.toContain('synthetic');
        let failed: any;
        try { execFileSync(process.execPath, [script, archive({ closed: false }), '--out', mkTmp()], { stdio: 'pipe' }); } catch (e) { failed = e; }
        expect(failed.status).toBe(2);
        expect(String(failed.stderr)).toContain('REFUSED');
    });
});
