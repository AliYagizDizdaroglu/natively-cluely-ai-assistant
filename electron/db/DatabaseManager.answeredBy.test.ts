// SPEC-qwen-fallback T24: an assist row round-trips `answeredBy` through save -> load -> re-save (the recovery path), array metadata is
// unchanged, and buildTimeline renders `ANSWER [assist] by <answeredBy>` with and without the field. Same node:sqlite shim as
// DatabaseManager.saveMeeting.test.ts.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

vi.mock('better-sqlite3', async () => {
    const { DatabaseSync } = (await import('module')).createRequire(process.cwd() + '/')('node:sqlite');
    class Database {
        private d: any;
        constructor(file: string) { this.d = new DatabaseSync(file, { enableForeignKeyConstraints: true }); }
        prepare(sql: string) {
            const s = this.d.prepare(sql);
            return { run: (...a: any[]) => s.run(...a), get: (...a: any[]) => s.get(...a), all: (...a: any[]) => s.all(...a) };
        }
        exec(sql: string) { this.d.exec(sql); }
        pragma(str: string, opts?: { simple?: boolean }) {
            const rows = this.d.prepare(`PRAGMA ${str}`).all() as any[];
            if (opts?.simple) return rows.length ? Object.values(rows[0])[0] : undefined;
            return rows;
        }
        transaction(fn: () => void) { return () => { this.d.exec('BEGIN'); try { fn(); this.d.exec('COMMIT'); } catch (e) { this.d.exec('ROLLBACK'); throw e; } }; }
        loadExtension() { throw new Error('no extension in test shim'); }
        close() { this.d.close(); }
    }
    return { default: Database };
});
let userData = '';
vi.mock('electron', () => ({
    app: { getPath: vi.fn(() => userData), getName: vi.fn(() => 'test'), on: vi.fn() },
    BrowserWindow: { getAllWindows: (): any[] => [] },
}));

import { DatabaseManager, Meeting } from './DatabaseManager';
import { buildTimeline } from '../archive/interviewFormat';

function meeting(usage: any[]): Meeting {
    return {
        id: 'm1', title: 'Processing...', date: new Date().toISOString(), duration: '0:05', summary: 'x',
        detailedSummary: { actionItems: [], keyPoints: [] },
        transcript: [{ speaker: 'interviewer', text: 'hello', timestamp: 1000 }], usage, isProcessed: false,
    };
}
const rawMeta = () => ((DatabaseManager.getInstance() as any).db.prepare('SELECT type, metadata_json FROM ai_interactions ORDER BY timestamp').all() as any[]).map((r) => [r.type, r.metadata_json]);

beforeEach(() => {
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'natively-dbtest-'));
    (DatabaseManager as any).instance = undefined;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    try { (DatabaseManager as any).instance?.db?.close(); } catch { /* closed */ }
    (DatabaseManager as any).instance = undefined;
    fs.rmSync(userData, { recursive: true, force: true });
    vi.restoreAllMocks();
});

describe('T24: answeredBy in the DB', () => {
    it('writes {"answeredBy":...} for an assist row, reads it back, and keeps it through a recovery re-save', () => {
        const db = DatabaseManager.getInstance();
        db.saveMeeting(meeting([
            { type: 'assist', timestamp: 2000, question: 'q1', answer: 'a1', answeredBy: 'qwen-local' },
            { type: 'assist', timestamp: 3000, question: 'q2', answer: 'a2', answeredBy: null },
            { type: 'assist', timestamp: 4000, question: 'q3', answer: 'a3' },
        ]), 500, 60000);
        expect(rawMeta()).toEqual([['assist', '{"answeredBy":"qwen-local"}'], ['assist', '{"answeredBy":null}'], ['assist', null]]);
        const loaded = db.getMeetingDetails('m1')!;
        expect(loaded.usage!.map((u: any) => u.answeredBy)).toEqual(['qwen-local', null, undefined]);
        expect('answeredBy' in loaded.usage![2]).toBe(false);
        db.saveMeeting(loaded, 500, 60000);   // IntelligenceManager.recoverUnprocessedMeetings -> persistence: details.usage goes back in
        expect(rawMeta()).toEqual([['assist', '{"answeredBy":"qwen-local"}'], ['assist', '{"answeredBy":null}'], ['assist', null]]);
    });   // mutation: the reader drops the field (the re-save loses it)
    it('array metadata is unchanged: items and followup_questions keep their array, and no answeredBy appears', () => {
        const db = DatabaseManager.getInstance();
        db.saveMeeting(meeting([
            { type: 'followup', timestamp: 2000, question: 'q', answer: 'a', items: ['x', 'y'] },
            { type: 'followup_questions', timestamp: 3000, answer: ['one', 'two'] as any },
        ]), 500, 60000);
        expect(rawMeta()).toEqual([['followup', '["x","y"]'], ['followup_questions', '["one","two"]']]);
        const u = db.getMeetingDetails('m1')!.usage as any[];
        expect(u[0].items).toEqual(['x', 'y']);
        expect(u[1].items).toEqual(['one', 'two']);
        expect('answeredBy' in u[0]).toBe(false);
    });   // mutation: the array path changed
    it('a non-assist row never gets the field written', () => {
        const db = DatabaseManager.getInstance();
        db.saveMeeting(meeting([{ type: 'chat', timestamp: 2000, question: 'q', answer: 'a', answeredBy: 'qwen-local' }]), 500, 60000);
        expect(rawMeta()).toEqual([['chat', null]]);
    });
});

describe('T24: buildTimeline reads the raw rows', () => {
    const m = { start_time: 0 };
    const row = (metadata_json: string | null) => ({ type: 'assist', timestamp: 61_000, user_query: 'What is X?', ai_response: 'The answer.', metadata_json });
    it('ANSWER [assist] by <answeredBy> when the metadata object has it', () => {
        expect(buildTimeline(m, [], [row('{"answeredBy":"qwen-local"}')])[0]).toBe('[01:01] ANSWER [assist] by qwen-local (question: What is X?)\nThe answer.');
    });   // mutation: the header not rendered
    it('without the field: today\'s line (null, no metadata, an array, a non-JSON value, an object without the key)', () => {
        for (const meta of [null, '{"answeredBy":null}', '["a","b"]', 'not json', '{"other":1}', '"str"']) {
            expect(buildTimeline(m, [], [row(meta)])[0], String(meta)).toBe('[01:01] ANSWER [assist] (question: What is X?)\nThe answer.');
        }
    });
});
