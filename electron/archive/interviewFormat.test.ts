import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';
import {
    mmss, slug, diagLineTime, sliceDiagLines, renderInterviewMarkdown, renderInterviewJson, interviewFolderName, skippedNote,
    dropDuplicatedAssistantLines, DIAG_BEFORE_MS, DIAG_AFTER_MS,
} from './interviewFormat';

const { DatabaseSync } = createRequire(__filename)('node:sqlite');
const SCRIPT = path.resolve(__dirname, '..', '..', 'scripts', 'export-interview.mjs');
const T0 = Date.UTC(2026, 10, 10, 12, 0, 0);
const iso = (offsetMs: number) => new Date(T0 + offsetMs).toISOString();

describe('interviewFormat helpers', () => {
    it('mmss', () => {
        expect(mmss(-1500)).toBe('-00:01');
        expect(mmss(61_000)).toBe('01:01');
    });
    it('slug', () => {
        expect(slug('  Docker & K8s!!')).toBe('docker-k8s');
        expect(slug('')).toBe('untitled');
        expect(slug('a'.repeat(41))).toBe('a'.repeat(40));
    });
    it('windows and note', () => {
        expect(DIAG_BEFORE_MS).toBe(60_000);
        expect(DIAG_AFTER_MS).toBe(300_000);
        expect(skippedNote(2)).toBe('skipped 2 malformed meeting row(s) (start_time is not an integer)');
    });
    it('dropDuplicatedAssistantLines drops only answer-identical assistant lines', () => {
        const r = dropDuplicatedAssistantLines(
            [{ speaker: 'assistant', content: 'A ' }, { speaker: 'assistant', content: 'B' }, { speaker: 'user', content: 'A' }],
            [{ ai_response: 'A' }],
        );
        expect(r.dropped).toBe(1);
        expect(r.kept.map((t: any) => t.content)).toEqual(['B', 'A']);
    });
    it('interviewFolderName', () => {
        const d = new Date(T0);
        const p = (n: number) => String(n).padStart(2, '0');
        const want = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}_docker-k8s`;
        expect(interviewFolderName(T0, 'Docker & K8s')).toBe(want);
    });
    it('diagLineTime', () => {
        expect(diagLineTime(`[2026-11-10T12:00:00.000Z] x`)).toBe(T0);
        expect(diagLineTime(`2026-11-10T12:00:00.000Z bare`)).toBe(T0);
        expect(diagLineTime('  continued')).toBeNull();
    });
    it('sliceDiagLines: continuation follows its line; boundaries inclusive', () => {
        const dur = 10_000;
        const lines = [
            `[${iso(-61_000)}] early`, 'cont of early',
            `[${iso(-60_000)}] at lower bound`, 'cont of kept',
            `[${iso(dur + 300_000)}] at upper bound`,
            `[${iso(dur + 300_001)}] late`, 'cont of late',
        ];
        expect(sliceDiagLines(lines, T0, dur)).toEqual([lines[2], lines[3], lines[4]]);
    });
});

describe('identity with scripts/export-interview.mjs', () => {
    let root: string;
    beforeAll(() => {
        root = fs.mkdtempSync(path.join(os.tmpdir(), 'fmt-'));
        const db = new DatabaseSync(path.join(root, 'full.db'));
        db.exec(`
            CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT, start_time INTEGER, duration_ms INTEGER, summary_json TEXT,
                created_at TEXT DEFAULT CURRENT_TIMESTAMP, calendar_event_id TEXT, source TEXT, is_processed INTEGER DEFAULT 1);
            CREATE TABLE transcripts (id INTEGER PRIMARY KEY AUTOINCREMENT, meeting_id TEXT, speaker TEXT, content TEXT, timestamp_ms INTEGER);
            CREATE TABLE ai_interactions (id INTEGER PRIMARY KEY AUTOINCREMENT, meeting_id TEXT, type TEXT, timestamp INTEGER, user_query TEXT,
                ai_response TEXT, metadata_json TEXT);
        `);
        const m = db.prepare('INSERT INTO meetings (id, title, start_time, duration_ms, summary_json, is_processed) VALUES (?, ?, ?, ?, ?, ?)');
        m.run('new', 'Backend Interview: Docker & K8s', T0, 125_000, '{}', 0);
        m.run('stray', 'stray-title', 'assist', 'x', '{}', 1);
        const t = db.prepare('INSERT INTO transcripts (meeting_id, speaker, content, timestamp_ms) VALUES (?, ?, ?, ?)');
        t.run('new', 'user', 'I would layer the image.', T0 + 70_000);
        t.run('new', 'interviewer', 'Tell me about Docker.', T0 + 5_000);
        t.run('new', 'assistant', 'Docker packages an app with its dependencies.', T0 + 8_500);
        const a = db.prepare('INSERT INTO ai_interactions (meeting_id, type, timestamp, user_query, ai_response, metadata_json) VALUES (?, ?, ?, ?, ?, ?)');
        a.run('new', 'assist', T0 + 8_000, 'Tell me about Docker.', 'Docker packages an app with its dependencies.', null);
        a.run('new', 'assist', T0 + 9_000, null, null, '{"k":1}');
        db.close();
        const logs = path.join(root, 'logs');
        fs.mkdirSync(logs);
        fs.writeFileSync(path.join(logs, 'natively_debug.log'), 'debug line\n');
        fs.writeFileSync(path.join(logs, 'verbal-diag.log'), [`[${iso(10_000)}] during`, 'cont', `[${iso(900_000)}] late`, ''].join('\n'));
    });
    afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

    it('md and json are byte-identical to the script output', () => {
        const out = path.join(root, 'out');
        const r = spawnSync(process.execPath, ['--no-warnings', SCRIPT, '--id', 'new', '--db', path.join(root, 'full.db'), '--logs', path.join(root, 'logs'), '--out', out], { encoding: 'utf8' });
        expect(r.status, r.stderr).toBe(0);
        const db = new DatabaseSync(path.join(root, 'full.db'), { readOnly: true });
        const meeting = db.prepare('SELECT * FROM meetings WHERE id = ?').get('new');
        const transcripts = db.prepare('SELECT * FROM transcripts WHERE meeting_id = ? ORDER BY timestamp_ms, id').all('new');
        const interactions = db.prepare('SELECT * FROM ai_interactions WHERE meeting_id = ? ORDER BY timestamp, id').all('new');
        db.close();
        const slice = fs.readFileSync(path.join(out, 'logs', 'verbal-diag.meeting.log'), 'utf8').split('\n').filter(Boolean).length;
        expect(slice).toBe(2);
        const logs = { copied: ['natively_debug.log', 'verbal-diag.log'], missing: ['natively_debug.log.1'], sliceLines: slice };
        const args = { meeting, transcripts, interactions, integrity: 'ok', skipped: 1, logs };
        expect(renderInterviewMarkdown(args)).toBe(fs.readFileSync(path.join(out, 'interview.md'), 'utf8'));
        expect(renderInterviewJson(args)).toBe(fs.readFileSync(path.join(out, 'interview.json'), 'utf8'));
    });
});
