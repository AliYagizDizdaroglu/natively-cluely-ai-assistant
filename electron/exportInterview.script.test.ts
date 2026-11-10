import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';
import fs from 'fs';
import os from 'os';
import path from 'path';

// Runs scripts/export-interview.mjs as a child process against a fixture natively.db built with node:sqlite
// (vite cannot import the prefix-only builtin, so it is required directly). Schema = DatabaseManager migration v1.
const { DatabaseSync } = createRequire(__filename)('node:sqlite');
const SCRIPT = path.resolve(__dirname, '..', 'scripts', 'export-interview.mjs');

const T0 = Date.UTC(2026, 10, 10, 12, 0, 0);
const iso = (offsetMs: number) => new Date(T0 + offsetMs).toISOString();

let root: string;

function makeDb(file: string, withMeetings: boolean) {
    const db = new DatabaseSync(file);
    db.exec(`
        CREATE TABLE meetings (id TEXT PRIMARY KEY, title TEXT, start_time INTEGER, duration_ms INTEGER, summary_json TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP, calendar_event_id TEXT, source TEXT, is_processed INTEGER DEFAULT 1);
        CREATE TABLE transcripts (id INTEGER PRIMARY KEY AUTOINCREMENT, meeting_id TEXT, speaker TEXT, content TEXT, timestamp_ms INTEGER,
            FOREIGN KEY(meeting_id) REFERENCES meetings(id) ON DELETE CASCADE);
        CREATE TABLE ai_interactions (id INTEGER PRIMARY KEY AUTOINCREMENT, meeting_id TEXT, type TEXT, timestamp INTEGER, user_query TEXT,
            ai_response TEXT, metadata_json TEXT, FOREIGN KEY(meeting_id) REFERENCES meetings(id) ON DELETE CASCADE);
    `);
    if (withMeetings) {
        const m = db.prepare('INSERT INTO meetings (id, title, start_time, duration_ms, summary_json, is_processed) VALUES (?, ?, ?, ?, ?, ?)');
        m.run('old', 'Older call', T0 - 86_400_000, 60_000, '{}', 1);
        m.run('new', 'Backend Interview: Docker & K8s', T0, 125_000, '{}', 0);
        // stray row as found in the corrupt production db: an ai_interactions record read back as a meeting
        m.run('stray', 'stray-title', 'assist', 'x', '{}', 1);
        const t = db.prepare('INSERT INTO transcripts (meeting_id, speaker, content, timestamp_ms) VALUES (?, ?, ?, ?)');
        // inserted out of chronological order on purpose
        t.run('new', 'user', 'I would layer the image.', T0 + 70_000);
        t.run('new', 'interviewer', 'Tell me about Docker.', T0 + 5_000);
        t.run('new', 'assistant', 'Layers are cached snapshots.', T0 + 66_000);
        t.run('new', 'assistant', 'Docker packages an app with its dependencies.', T0 + 8_500); // same text as the ANSWER below
        t.run('old', 'interviewer', 'OLD-ONLY LINE', T0 - 86_400_000 + 1000);
        const a = db.prepare('INSERT INTO ai_interactions (meeting_id, type, timestamp, user_query, ai_response, metadata_json) VALUES (?, ?, ?, ?, ?, ?)');
        a.run('new', 'assist', T0 + 8_000, 'Tell me about Docker.', 'Docker packages an app with its dependencies.', null);
    }
    db.close();
}

function run(args: string[]) {
    return spawnSync(process.execPath, ['--no-warnings', SCRIPT, ...args], { encoding: 'utf8' });
}

beforeAll(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'export-interview-'));
    makeDb(path.join(root, 'full.db'), true);
    makeDb(path.join(root, 'empty.db'), false);
    const logs = path.join(root, 'logs');
    fs.mkdirSync(logs);
    fs.writeFileSync(path.join(logs, 'natively_debug.log'), 'debug line\n');
    // natively_debug.log.1 deliberately absent
    fs.writeFileSync(path.join(logs, 'verbal-diag.log'), [
        `[${iso(-120_000)}] too early (more than 60 s before start)`,
        'continuation of a dropped line',
        `[${iso(-30_000)}] pre-roll inside window`,
        `[${iso(10_000)}] during the meeting`,
        'continuation line without a timestamp',
        `[${iso(125_000 + 299_000)}] just inside the +300 s tail`,
        `[${iso(125_000 + 301_000)}] too late`,
        'continuation of another dropped line',
        '',
    ].join('\n'));
});
afterAll(() => fs.rmSync(root, { recursive: true, force: true }));

describe('export-interview --list', () => {
    it('prints newest first with index, duration, counts and processed', () => {
        const r = run(['--list', '--db', path.join(root, 'full.db')]);
        expect(r.status).toBe(0);
        const lines = r.stdout.trim().split('\n');
        expect(lines[1]).toMatch(/^0\s/);
        expect(lines[1]).toContain('02:05');
        expect(lines[1]).toContain('Backend Interview: Docker & K8s');
        expect(lines[1]).toMatch(/\s4\s+1\s+no\s/);
        expect(r.stdout).toContain('skipped 1 malformed meeting row(s)');
        expect(r.stdout).not.toContain('stray-title');
        expect(lines[2]).toMatch(/^1\s/);
        expect(lines[2]).toMatch(/\s1\s+0\s+yes\s/);
    });
});

describe('export-interview export', () => {
    it('writes a merged, labelled, offset timeline plus json and logs', () => {
        const out = path.join(root, 'out1');
        const r = run(['--db', path.join(root, 'full.db'), '--logs', path.join(root, 'logs'), '--out', out]);
        expect(r.status).toBe(0);
        expect(r.stdout).toContain(out);
        expect(r.stdout).toContain('transcript lines: 4');
        expect(r.stdout).toContain('skipped 1 malformed meeting row(s)');
        expect(r.stdout).toContain('answers: 1');
        expect(r.stdout).not.toContain('Tell me about Docker');

        const md = fs.readFileSync(path.join(out, 'interview.md'), 'utf8');
        expect(md).toContain('# Backend Interview: Docker & K8s');
        expect(md).toContain('- Duration: 02:05');
        expect(md).toContain('- Transcript lines: 4');
        expect(md).toContain('skipped 1 malformed meeting row(s)');
        expect(md).toContain('1 ASSISTANT line(s) identical to an ANSWER omitted');
        expect(md.split('Docker packages an app with its dependencies.').length - 1).toBe(1);
        expect(md).not.toContain('stray-title');
        expect(md).toContain('- Answers: 1');
        expect(md).toContain('- Processed: no');
        expect(md).toContain('- DB quick_check: ok');
        expect(md).toContain('Logs missing: natively_debug.log.1');
        const order = [
            '[00:05] INTERVIEWER: Tell me about Docker.',
            '[00:08] ANSWER [assist] (question: Tell me about Docker.)',
            '[01:06] ASSISTANT: Layers are cached snapshots.',
            '[01:10] ME: I would layer the image.',
        ].map((needle) => md.indexOf(needle));
        expect(order.every((i) => i >= 0)).toBe(true);
        expect([...order].sort((a, b) => a - b)).toEqual(order);
        expect(md).toContain('Docker packages an app with its dependencies.');
        expect(md).not.toContain('OLD-ONLY LINE');

        const json = JSON.parse(fs.readFileSync(path.join(out, 'interview.json'), 'utf8'));
        expect(json.meeting.id).toBe('new');
        expect(json.transcripts).toHaveLength(4);
        expect(json.interactions).toHaveLength(1);
        expect(json.integrity).toBe('ok');

        expect(fs.existsSync(path.join(out, 'logs', 'natively_debug.log'))).toBe(true);
        expect(fs.existsSync(path.join(out, 'logs', 'natively_debug.log.1'))).toBe(false);
        expect(fs.existsSync(path.join(out, 'logs', 'verbal-diag.log'))).toBe(true);
        const slice = fs.readFileSync(path.join(out, 'logs', 'verbal-diag.meeting.log'), 'utf8').trim().split('\n');
        expect(slice.map((l) => l.replace(/^\[[^\]]+\] /, ''))).toEqual([
            'pre-roll inside window',
            'during the meeting',
            'continuation line without a timestamp',
            'just inside the +300 s tail',
        ]);
    });

    it('--id and --index pick a specific meeting', () => {
        const byId = path.join(root, 'out-id');
        expect(run(['--id', 'old', '--db', path.join(root, 'full.db'), '--logs', root, '--out', byId]).status).toBe(0);
        expect(fs.readFileSync(path.join(byId, 'interview.md'), 'utf8')).toContain('OLD-ONLY LINE');
        const byIdx = path.join(root, 'out-idx');
        expect(run(['--index', '1', '--db', path.join(root, 'full.db'), '--logs', root, '--out', byIdx]).status).toBe(0);
        expect(fs.readFileSync(path.join(byIdx, 'interview.md'), 'utf8')).toContain('# Older call');
    });

    it('default out dir is Documents/natively-interviews/<date>_<hhmm>_<slug> under USERPROFILE', () => {
        const home = path.join(root, 'home');
        fs.mkdirSync(home);
        const r = spawnSync(process.execPath, ['--no-warnings', SCRIPT, '--db', path.join(root, 'full.db'), '--logs', root], {
            encoding: 'utf8', env: { ...process.env, USERPROFILE: home, HOME: home },
        });
        expect(r.status).toBe(0);
        const base = path.join(home, 'Documents', 'natively-interviews');
        const dirs = fs.readdirSync(base);
        expect(dirs).toHaveLength(1);
        expect(dirs[0]).toMatch(/^2026-11-10_\d{4}_backend-interview-docker-k8s$/);
    });
});

describe('export-interview errors', () => {
    const expectFail = (r: ReturnType<typeof run>, text: string) => {
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(text);
        expect(r.stdout).toBe('');
    };
    it('no meetings', () => {
        expectFail(run(['--db', path.join(root, 'empty.db'), '--out', path.join(root, 'x')]), 'no meetings');
        expectFail(run(['--list', '--db', path.join(root, 'empty.db')]), 'no meetings');
    });
    it('unknown id', () => {
        expectFail(run(['--id', 'nope', '--db', path.join(root, 'full.db'), '--out', path.join(root, 'x')]), 'no meeting with id nope');
    });
    it('index out of range', () => {
        expectFail(run(['--index', '5', '--db', path.join(root, 'full.db'), '--out', path.join(root, 'x')]), 'out of range');
    });
    it('missing database names the path', () => {
        const missing = path.join(root, 'missing.db');
        expectFail(run(['--db', missing]), missing);
    });
    it('an unwritable out dir names the out path, not the database', () => {
        const blocker = path.join(root, 'blocker');
        fs.writeFileSync(blocker, 'a file where a directory is needed');
        const out = path.join(blocker, 'sub');
        const r = run(['--db', path.join(root, 'full.db'), '--logs', root, '--out', out]);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(out);
        expect(r.stderr).not.toContain('database:');
    });
    it('unreadable database names the path', () => {
        const junk = path.join(root, 'junk.db');
        fs.writeFileSync(junk, 'this is not a sqlite file at all, just text padding '.repeat(100));
        const r = run(['--list', '--db', junk]);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain('export-interview:');
        expect(r.stderr).toContain(junk);
    });
});
