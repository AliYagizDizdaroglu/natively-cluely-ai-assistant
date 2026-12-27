// R1 H1: shown / turn / writer survive save, read back and re-save (crash recovery does exactly that). The real methods over node:sqlite.
import { describe, it, expect, vi } from 'vitest';
import { createRequire } from 'module';

vi.mock('electron', () => ({ app: { getPath: vi.fn(() => 'C:/tmp'), getName: vi.fn(() => 'test'), on: vi.fn(), isPackaged: false }, ipcMain: { handle: vi.fn(), on: vi.fn() } }));
vi.mock('better-sqlite3', () => ({ default: vi.fn() }));
vi.mock('sqlite-vec', () => ({ load: vi.fn(), getLoadablePath: vi.fn() }));

import { DatabaseManager } from './DatabaseManager';

const { DatabaseSync } = createRequire(__filename)('node:sqlite');

describe('usage rows through the database', () => {
    it('save, read, save again: the metadata is unchanged', () => {
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const raw = new DatabaseSync(':memory:');
        raw.exec(`CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT, start_time INTEGER, duration_ms INTEGER, summary_json TEXT, created_at TEXT, calendar_event_id TEXT, source TEXT, is_processed INTEGER);
            CREATE TABLE transcripts (id INTEGER PRIMARY KEY, meeting_id TEXT, speaker TEXT, content TEXT, timestamp_ms INTEGER);
            CREATE TABLE ai_interactions (id INTEGER PRIMARY KEY, meeting_id TEXT, type TEXT, timestamp INTEGER, user_query TEXT, ai_response TEXT, metadata_json TEXT);`);
        const self = { db: { prepare: (sql: string) => raw.prepare(sql), transaction: (fn: () => unknown) => fn } };
        const meta = () => raw.prepare('SELECT metadata_json FROM ai_interactions ORDER BY timestamp').all().map((r: any) => r.metadata_json);
        const usage = [{ type: 'assist', timestamp: 1, question: 'q', answer: 'a', answeredBy: 'm', shown: false, turn: 3 }];
        DatabaseManager.prototype.saveMeeting.call(self, { id: 'x', title: 't', date: '2026-12-24', duration: '0:01', summary: '', usage } as any, 0, 1000);
        const first = meta();
        const back = DatabaseManager.prototype.getMeetingDetails.call(self, 'x')!;
        DatabaseManager.prototype.saveMeeting.call(self, back, 0, 1000);
        expect(first).toEqual(['{"answeredBy":"m","shown":false,"turn":3}']);
        expect(meta()).toEqual(first);
    });
});
