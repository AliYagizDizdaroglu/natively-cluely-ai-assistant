#!/usr/bin/env node
// Exports one saved interview (meeting) from natively.db plus the matching log slices into a folder.
//
//   node scripts/export-interview.mjs --list
//   node scripts/export-interview.mjs [--id <meetingId> | --index <n>] [--db <path>] [--logs <dir>] [--out <dir>]
//
// --index 0 is the newest meeting (the default), as numbered by --list. Needs Node >= 22 (node:sqlite).
// The database is opened read-only, so it is safe while the app is running (WAL).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const LOG_FILES = ['natively_debug.log', 'natively_debug.log.1', 'verbal-diag.log'];
const LIST_LIMIT = 15;
// verbal-diag slice: a little before the start (pre-roll) and well after the end (late answers, summaries).
const DIAG_BEFORE_MS = 60_000;
const DIAG_AFTER_MS = 300_000;

function fail(message) {
    process.stderr.write(`export-interview: ${message}\n`);
    process.exit(1);
}

function parseArgs(argv) {
    const opts = { list: false };
    const valued = new Set(['id', 'index', 'db', 'logs', 'out']);
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--list') { opts.list = true; continue; }
        const name = a.startsWith('--') ? a.slice(2) : null;
        if (!name || !valued.has(name)) fail(`unknown argument: ${a}`);
        const v = argv[++i];
        if (v === undefined || v.startsWith('--')) fail(`--${name} needs a value`);
        opts[name] = v;
    }
    if (opts.id !== undefined && opts.index !== undefined) fail('use --id or --index, not both');
    if (opts.index !== undefined && !/^\d+$/.test(opts.index)) fail(`--index must be a non-negative integer, got "${opts.index}"`);
    return opts;
}

function defaultDbPath() {
    if (process.env.APPDATA) return path.join(process.env.APPDATA, 'natively', 'natively.db');
    if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'natively', 'natively.db');
    return path.join(os.homedir(), '.config', 'natively', 'natively.db');
}

const pad = (n) => String(n).padStart(2, '0');
function localStamp(ms) {
    const d = new Date(ms);
    return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, hm: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}
function mmss(ms) {
    const sign = ms < 0 ? '-' : '';
    const total = Math.floor(Math.abs(ms) / 1000);
    return `${sign}${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}
function slug(title) {
    const s = String(title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return s || 'untitled';
}

function openDb(dbPath) {
    if (!fs.existsSync(dbPath)) fail(`database not found: ${dbPath}`);
    let DatabaseSync;
    try {
        ({ DatabaseSync } = require('node:sqlite'));
    } catch (err) {
        fail(`node:sqlite is unavailable (Node >= 22 required, running ${process.version}): ${err.message}`);
    }
    try {
        return new DatabaseSync(dbPath, { readOnly: true });
    } catch (err) {
        return fail(`could not open ${dbPath} read-only: ${err.message}`);
    }
}

function quickCheck(db) {
    try {
        const lines = db.prepare('PRAGMA quick_check').all().map((r) => String(Object.values(r)[0]));
        return lines.length === 1 && lines[0] === 'ok' ? 'ok' : `FAILED: ${lines.slice(0, 5).join(' | ')}`;
    } catch (err) {
        return `FAILED: quick_check threw: ${err.message}`;
    }
}

function listMeetings(db) {
    return db.prepare(`
        SELECT m.id, m.title, m.start_time, m.duration_ms, m.is_processed,
               (SELECT COUNT(*) FROM transcripts t WHERE t.meeting_id = m.id) AS lines,
               (SELECT COUNT(*) FROM ai_interactions a WHERE a.meeting_id = m.id) AS answers
        FROM meetings m WHERE typeof(m.start_time) = 'integer' ORDER BY m.start_time DESC, m.rowid DESC LIMIT ?
    `).all(LIST_LIMIT);
}

// Corrupt databases have shown stray rows (other tables' records read back as meetings) whose start_time is
// TEXT. SQLite sorts TEXT above every integer, so they would be "newest": skip them, loudly.
function countSkipped(db) {
    return db.prepare("SELECT COUNT(*) AS n FROM meetings WHERE typeof(start_time) <> 'integer'").get().n;
}
const skippedNote = (n) => `skipped ${n} malformed meeting row(s) (start_time is not an integer)`;

function printList(rows, dbPath, skipped) {
    if (rows.length === 0) fail(`no meetings in ${dbPath}` + (skipped ? ` (${skippedNote(skipped)})` : ''));
    process.stdout.write('idx  start             duration  lines  answers  processed  title\n');
    rows.forEach((m, i) => {
        const s = localStamp(m.start_time);
        process.stdout.write(
            `${String(i).padEnd(4)} ${s.date} ${s.hm}  ${mmss(m.duration_ms).padEnd(8)}  ${String(m.lines).padEnd(5)}  ${String(m.answers).padEnd(7)}  ${(m.is_processed ? 'yes' : 'no').padEnd(9)}  ${m.title}\n`
        );
    });
    if (skipped) process.stdout.write(`${skippedNote(skipped)}\n`);
}

function pickMeeting(db, opts, dbPath) {
    if (opts.id !== undefined) {
        const m = db.prepare("SELECT * FROM meetings WHERE id = ? AND typeof(start_time) = 'integer'").get(opts.id);
        if (!m) fail(`no meeting with id ${opts.id} in ${dbPath} (a row whose start_time is not an integer counts as malformed and is skipped)`);
        return m;
    }
    const idx = opts.index === undefined ? 0 : Number(opts.index);
    const rows = db.prepare("SELECT * FROM meetings WHERE typeof(start_time) = 'integer' ORDER BY start_time DESC, rowid DESC LIMIT ?").all(idx + 1);
    if (rows.length === 0) fail(`no meetings in ${dbPath}` + (countSkipped(db) ? ` (${skippedNote(countSkipped(db))})` : ''));
    if (idx >= rows.length) fail(`--index ${idx} is out of range: only ${rows.length} meeting(s) (0 = newest)`);
    return rows[idx];
}

function copyLogs(logsDir, outDir, meeting) {
    const logOut = path.join(outDir, 'logs');
    fs.mkdirSync(logOut, { recursive: true });
    const copied = [];
    const missing = [];
    for (const name of LOG_FILES) {
        const src = path.join(logsDir, name);
        if (fs.existsSync(src)) { fs.copyFileSync(src, path.join(logOut, name)); copied.push(name); } else missing.push(name);
    }
    let sliceLines = null;
    const diag = path.join(logsDir, 'verbal-diag.log');
    if (fs.existsSync(diag)) {
        const from = meeting.start_time - DIAG_BEFORE_MS;
        const to = meeting.start_time + meeting.duration_ms + DIAG_AFTER_MS;
        const allLines = fs.readFileSync(diag, 'utf8').split(/\r?\n/);
        if (allLines[allLines.length - 1] === '') allLines.pop();
        // A line without a leading timestamp continues the previous message: it follows that line's fate.
        let inWindow = false;
        const kept = allLines.filter((line) => {
            const m = /^\[?(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\]?/.exec(line);
            if (m) {
                const t = Date.parse(m[1]);
                inWindow = t >= from && t <= to;
            }
            return inWindow;
        });
        fs.writeFileSync(path.join(logOut, 'verbal-diag.meeting.log'), kept.length ? kept.join('\n') + '\n' : '');
        sliceLines = kept.length;
    }
    return { copied, missing, sliceLines };
}

const LABELS = { interviewer: 'INTERVIEWER', user: 'ME', assistant: 'ASSISTANT' };

// The app also writes every answer into the transcript as an ASSISTANT line. When its text equals an ANSWER's
// answer it is the same thing twice: drop it. ASSISTANT lines with no matching ANSWER (Live-shown answers) stay.
function dropDuplicatedAssistantLines(transcripts, interactions) {
    const answers = new Set(interactions.map((a) => (a.ai_response ?? '').trim()).filter(Boolean));
    const kept = transcripts.filter((t) => !(t.speaker === 'assistant' && answers.has(String(t.content).trim())));
    return { kept, dropped: transcripts.length - kept.length };
}

function buildTimeline(meeting, transcripts, interactions) {
    const items = [
        ...transcripts.map((t, i) => ({ t: t.timestamp_ms, order: 0, seq: i, kind: 't', row: t })),
        ...interactions.map((a, i) => ({ t: a.timestamp, order: 1, seq: i, kind: 'a', row: a })),
    ];
    items.sort((x, y) => (x.t - y.t) || (x.order - y.order) || (x.seq - y.seq));
    return items.map((it) => {
        const off = mmss(it.t - meeting.start_time);
        if (it.kind === 't') {
            const label = LABELS[it.row.speaker] ?? String(it.row.speaker).toUpperCase();
            return `[${off}] ${label}: ${it.row.content}`;
        }
        const a = it.row;
        const q = a.user_query ? ` (question: ${a.user_query})` : '';
        const body = a.ai_response ?? a.metadata_json ?? '';
        return `[${off}] ANSWER [${a.type}]${q}\n${body}`;
    });
}

function main() {
    const opts = parseArgs(process.argv.slice(2));
    const dbPath = path.resolve(opts.db ?? defaultDbPath());
    const db = openDb(dbPath);

    // The open is lazy: a file that is not a database only fails on the first query.
    const readDb = (fn) => {
        try { return fn(); } catch (err) { return fail(`${err?.message ?? err} (database: ${dbPath})`); }
    };

    if (opts.list) {
        const [rows, skipped] = readDb(() => [listMeetings(db), countSkipped(db)]);
        printList(rows, dbPath, skipped);
        return;
    }

    const { meeting, transcripts, interactions, integrity, skipped } = readDb(() => {
        const meeting = pickMeeting(db, opts, dbPath);
        return {
            meeting,
            transcripts: db.prepare('SELECT * FROM transcripts WHERE meeting_id = ? ORDER BY timestamp_ms, id').all(meeting.id),
            interactions: db.prepare('SELECT * FROM ai_interactions WHERE meeting_id = ? ORDER BY timestamp, id').all(meeting.id),
            integrity: quickCheck(db),
            skipped: countSkipped(db),
        };
    });

    const s = localStamp(meeting.start_time);
    const outDir = path.resolve(
        opts.out ?? path.join(os.homedir(), 'Documents', 'natively-interviews', `${s.date}_${s.hm.replace(':', '')}_${slug(meeting.title)}`)
    );
    const logsDir = path.resolve(opts.logs ?? path.join(SCRIPT_DIR, '..'));
    let logs;
    try {
        fs.mkdirSync(outDir, { recursive: true });
        logs = copyLogs(logsDir, outDir, meeting);
    } catch (err) {
        fail(`could not write the export to ${outDir} (logs from ${logsDir}): ${err.message}`);
    }
    const timelineTranscripts = dropDuplicatedAssistantLines(transcripts, interactions);

    const header = [
        `# ${meeting.title}`,
        '',
        `- Start (local): ${s.date} ${s.hm}`,
        `- Duration: ${mmss(meeting.duration_ms)}`,
        `- Transcript lines: ${transcripts.length}`,
        `- Answers: ${interactions.length}`,
        `- Processed: ${meeting.is_processed ? 'yes' : 'no'}`,
        `- DB quick_check: ${integrity}`,
        ...(skipped ? [`- WARNING: ${skippedNote(skipped)}`] : []),
        ...(timelineTranscripts.dropped
            ? [`- Timeline note: ${timelineTranscripts.dropped} ASSISTANT line(s) identical to an ANSWER omitted (the app logs each answer in both places; interview.json keeps all rows)`]
            : []),
        `- Meeting id: ${meeting.id}`,
        `- Logs copied: ${logs.copied.length ? logs.copied.join(', ') : 'none'}`,
        ...(logs.missing.length ? [`- Logs missing: ${logs.missing.join(', ')}`] : []),
        ...(logs.sliceLines !== null ? [`- verbal-diag.meeting.log: ${logs.sliceLines} line(s)`] : []),
        '',
        '## Timeline',
        '',
    ];
    const timeline = buildTimeline(meeting, timelineTranscripts.kept, interactions);
    try {
        fs.writeFileSync(path.join(outDir, 'interview.md'), header.join('\n') + timeline.join('\n\n') + '\n');
        fs.writeFileSync(path.join(outDir, 'interview.json'), JSON.stringify({ meeting, transcripts, interactions, integrity }, null, 2));
    } catch (err) {
        fail(`could not write the export to ${outDir}: ${err.message}`);
    }

    process.stdout.write(
        `Exported to ${outDir}\n  transcript lines: ${transcripts.length}\n  answers: ${interactions.length}\n  quick_check: ${integrity}\n  logs copied: ${logs.copied.length}, missing: ${logs.missing.length}\n` +
        (skipped ? `  ${skippedNote(skipped)}\n` : '')
    );
}

main();
