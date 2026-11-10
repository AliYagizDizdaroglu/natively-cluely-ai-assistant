import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';

// better-sqlite3 in node_modules is built for Electron's ABI and cannot load under plain node. This shim
// backs the same API surface DatabaseManager uses with node:sqlite, so saveMeeting's EXACT SQL runs on a
// real SQLite engine. `shim.foreignKeys` lets a test turn FK enforcement off (the case the code must not rely on).
const shim = vi.hoisted(() => ({ foreignKeys: true, quickCheck: null as null | Array<{ quick_check: string }> }));

vi.mock('better-sqlite3', async () => {
    // vite cannot resolve the prefix-only builtin 'node:sqlite' through import(); a real require can.
    const { DatabaseSync } = (await import('module')).createRequire(process.cwd() + '/')('node:sqlite');
    class Database {
        private d: any;
        constructor(file: string) {
            this.d = new DatabaseSync(file, { enableForeignKeyConstraints: shim.foreignKeys });
        }
        prepare(sql: string) {
            const s = this.d.prepare(sql);
            return { run: (...a: any[]) => s.run(...a), get: (...a: any[]) => s.get(...a), all: (...a: any[]) => s.all(...a) };
        }
        exec(sql: string) { this.d.exec(sql); }
        pragma(str: string, opts?: { simple?: boolean }) {
            if (str.startsWith('quick_check') && shim.quickCheck) return shim.quickCheck;
            const rows = this.d.prepare(`PRAGMA ${str}`).all() as any[];
            if (opts?.simple) return rows.length ? Object.values(rows[0])[0] : undefined;
            return rows;
        }
        transaction(fn: () => void) {
            return () => {
                this.d.exec('BEGIN');
                try { fn(); this.d.exec('COMMIT'); } catch (e) { this.d.exec('ROLLBACK'); throw e; }
            };
        }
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
import { MeetingPersistence } from '../MeetingPersistence';
import { SessionTracker } from '../SessionTracker';

function meeting(id: string, nTranscript: number, nUsage: number, isProcessed = false): Meeting {
    return {
        id, title: 'Processing...', date: new Date().toISOString(), duration: '0:05', summary: 'Generating summary...',
        detailedSummary: { actionItems: [], keyPoints: [] },
        transcript: Array.from({ length: nTranscript }, (_, i) => ({ speaker: 'interviewer', text: `line ${i}`, timestamp: 1000 + i })),
        usage: Array.from({ length: nUsage }, (_, i) => ({ type: 'assist' as const, timestamp: 2000 + i, question: `q${i}`, answer: `a${i}` })),
        isProcessed,
    };
}
const count = (table: string, id: string) =>
    ((DatabaseManager.getInstance() as any).db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE meeting_id = ?`).get(id) as any).n;
const meetingRows = (id: string) =>
    ((DatabaseManager.getInstance() as any).db.prepare('SELECT COUNT(*) AS n FROM meetings WHERE id = ?').get(id) as any).n;

beforeEach(() => {
    userData = fs.mkdtempSync(path.join(os.tmpdir(), 'natively-dbtest-'));
    (DatabaseManager as any).instance = undefined;
    shim.quickCheck = null;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
    try { (DatabaseManager as any).instance?.db?.close(); } catch { /* already closed */ }
    (DatabaseManager as any).instance = undefined;
    fs.rmSync(userData, { recursive: true, force: true });
    shim.foreignKeys = true;
    vi.restoreAllMocks();
});

describe.each([true, false])('DatabaseManager.saveMeeting re-save (foreign keys %s)', (fk) => {
    it('keeps one meeting row and no duplicate children after repeated autosaves + the final save', () => {
        shim.foreignKeys = fk;
        const db = DatabaseManager.getInstance();
        db.saveMeeting(meeting('m1', 3, 1), 5000, 60000);
        db.saveMeeting(meeting('m1', 5, 2), 5000, 120000);
        db.saveMeeting(meeting('m1', 7, 3, true), 5000, 180000);
        expect(meetingRows('m1')).toBe(1);
        expect(count('transcripts', 'm1')).toBe(7);
        expect(count('ai_interactions', 'm1')).toBe(3);
    });

    it("does not touch another meeting's children", () => {
        shim.foreignKeys = fk;
        const db = DatabaseManager.getInstance();
        db.saveMeeting(meeting('other', 4, 2), 1000, 1000);
        db.saveMeeting(meeting('m1', 3, 1), 5000, 60000);
        db.saveMeeting(meeting('m1', 3, 1), 5000, 60000);
        expect(count('transcripts', 'other')).toBe(4);
        expect(count('ai_interactions', 'other')).toBe(2);
    });
});

describe('DatabaseManager startup integrity check', () => {
    it('logs ok on a healthy database', () => {
        DatabaseManager.getInstance();
        expect((console.log as any).mock.calls.some((c: any[]) => c[0] === '[DatabaseManager] integrity: ok')).toBe(true);
    });

    it('logs the first 5 result lines on failure', () => {
        shim.quickCheck = Array.from({ length: 8 }, (_, i) => ({ quick_check: `bad page ${i}` }));
        DatabaseManager.getInstance();
        const err = (console.error as any).mock.calls.find((c: any[]) => String(c[0]).startsWith('[DatabaseManager] INTEGRITY FAILED'));
        expect(err).toBeDefined();
        expect(String(err[0])).toContain('bad page 4');
        expect(String(err[0])).not.toContain('bad page 5');
    });
});

describe('getMeetingExportRows / getStartupIntegrity (R7)', () => {
    it('returns the meeting, transcripts ordered by timestamp_ms and answers ordered by timestamp, with the DB column names', () => {
        const db = DatabaseManager.getInstance();
        const m = meeting('exp', 0, 0);
        m.transcript = [
            { speaker: 'user', text: 'third', timestamp: 3000 },
            { speaker: 'interviewer', text: 'first', timestamp: 1000 },
            { speaker: 'assistant', text: 'second', timestamp: 2000 },
        ];
        m.usage = [
            { type: 'assist', timestamp: 2500, question: 'q2', answer: 'a2' },
            { type: 'assist', timestamp: 1500, question: 'q1', answer: 'a1' },
        ];
        db.saveMeeting(m, 5000, 60000);
        const r = db.getMeetingExportRows('exp');
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.meeting.id).toBe('exp');
        expect(r.meeting.start_time).toBe(5000);
        expect(r.transcripts.map((t: any) => t.content)).toEqual(['first', 'second', 'third']);
        expect(r.transcripts[0].timestamp_ms).toBe(1000);
        expect(r.interactions.map((a: any) => a.ai_response)).toEqual(['a1', 'a2']);
    });

    it('says why a row is absent', () => {
        const db = DatabaseManager.getInstance();
        expect(db.getMeetingExportRows('nope')).toEqual({ ok: false, reason: 'no row' });
        (db as any).db.prepare('INSERT INTO meetings (id, title, start_time, duration_ms, summary_json, is_processed) VALUES (?, ?, ?, ?, ?, ?)')
            .run('stray', 't', 'assist', 'x', '{}', 1);
        expect(db.getMeetingExportRows('stray')).toEqual({ ok: false, reason: 'start_time not integer' });
        (db as any).db.close();
        (db as any).db = null;
        expect(db.getMeetingExportRows('exp')).toEqual({ ok: false, reason: 'db not open' });
    });

    it('getStartupIntegrity: ok on a healthy database, FAILED: ... on a bad quick_check', () => {
        expect(DatabaseManager.getInstance().getStartupIntegrity()).toBe('ok');
        (DatabaseManager as any).instance.db.close();
        (DatabaseManager as any).instance = undefined;
        shim.quickCheck = [{ quick_check: 'bad page 1' }, { quick_check: 'bad page 2' }];
        expect(DatabaseManager.getInstance().getStartupIntegrity()).toBe('FAILED: bad page 1 | bad page 2');
    });
});

describe('recoverUnprocessedMeetings keeps the row own timing (C1)', () => {
    it('start_time and duration_ms survive recovery of an autosaved row whose created_at is later', async () => {
        const db = DatabaseManager.getInstance();
        const S = Date.UTC(2026, 10, 10, 12, 0, 0);
        const D = 1_800_000;
        const m = meeting('crashed', 3, 1); // isProcessed false, as an autosave writes it
        m.date = new Date(S + D).toISOString(); // created_at = the last autosave, 30 min after the start
        db.saveMeeting(m, S, D);

        const persistence = new MeetingPersistence(new SessionTracker(), { generateMeetingSummary: async (): Promise<any> => null } as any);
        await persistence.recoverUnprocessedMeetings();

        const row = (db as any).db.prepare('SELECT start_time, duration_ms, is_processed FROM meetings WHERE id = ?').get('crashed');
        expect(row.is_processed).toBe(1);
        expect(row.start_time).toBe(S);
        expect(row.duration_ms).toBe(D);
        expect(count('transcripts', 'crashed')).toBe(3);
    });
});
