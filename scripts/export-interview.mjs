#!/usr/bin/env node
// Exports one saved interview (meeting) from natively.db plus the matching log slices into a folder.
//
//   node scripts/export-interview.mjs --list
//   node scripts/export-interview.mjs [--id <meetingId> | --index <n>] [--db <path>] [--logs <dir>] [--out <dir>]
//
// --index 0 is the newest meeting (the default), as numbered by --list. Needs Node >= 22.18 (node:sqlite, and type stripping for electron/archive/interviewFormat.ts).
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
// The format (labels, timeline, md/json rendering, diag slicing) is shared with the app's archive: one source.
let fmt;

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

function printList(rows, dbPath, skipped) {
    const { localStamp, mmss, skippedNote } = fmt;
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
    const { skippedNote } = fmt;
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
        const allLines = fs.readFileSync(diag, 'utf8').split(/\r?\n/);
        if (allLines[allLines.length - 1] === '') allLines.pop();
        const kept = fmt.sliceDiagLines(allLines, meeting.start_time, meeting.duration_ms);
        fs.writeFileSync(path.join(logOut, 'verbal-diag.meeting.log'), kept.length ? kept.join('\n') + '\n' : '');
        sliceLines = kept.length;
    }
    return { copied, missing, sliceLines };
}

async function main() {
    try {
        fmt = await import(new URL('../electron/archive/interviewFormat.ts', import.meta.url).href);
    } catch (err) {
        fail(`could not load electron/archive/interviewFormat.ts (Node >= 22.18 needed for type stripping, running ${process.version}): ${err.message}`);
    }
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

    const { skippedNote } = fmt;
    const outDir = path.resolve(
        opts.out ?? path.join(os.homedir(), 'Documents', 'natively-interviews', fmt.interviewFolderName(meeting.start_time, meeting.title))
    );
    const logsDir = path.resolve(opts.logs ?? path.join(SCRIPT_DIR, '..'));
    let logs;
    try {
        fs.mkdirSync(outDir, { recursive: true });
        logs = copyLogs(logsDir, outDir, meeting);
    } catch (err) {
        fail(`could not write the export to ${outDir} (logs from ${logsDir}): ${err.message}`);
    }
    try {
        const renderArgs = { meeting, transcripts, interactions, integrity, skipped, logs };
        fs.writeFileSync(path.join(outDir, 'interview.md'), fmt.renderInterviewMarkdown(renderArgs));
        fs.writeFileSync(path.join(outDir, 'interview.json'), fmt.renderInterviewJson(renderArgs));
    } catch (err) {
        fail(`could not write the export to ${outDir}: ${err.message}`);
    }

    process.stdout.write(
        `Exported to ${outDir}\n  transcript lines: ${transcripts.length}\n  answers: ${interactions.length}\n  quick_check: ${integrity}\n  logs copied: ${logs.copied.length}, missing: ${logs.missing.length}\n` +
        (skipped ? `  ${skippedNote(skipped)}\n` : '')
    );
}

await main();
