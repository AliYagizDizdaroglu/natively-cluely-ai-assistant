// The interview export format, shared by scripts/export-interview.mjs and the in-app archive (InterviewArchive).
//
// Node loads this file directly through type stripping (Node >= 22.18), because the script runs outside the
// Electron build. So: no `import` statements, no enums, no namespaces, no parameter properties — erasable
// TypeScript only, with every type declared inline.

// verbal-diag slice: a little before the start (pre-roll) and well after the end (late answers, summaries).
export const DIAG_BEFORE_MS = 60_000;
export const DIAG_AFTER_MS = 300_000;

export interface InterviewLogsInfo {
    copied: string[];
    missing: string[];
    sliceLines: number | null;
}

export const pad = (n: number): string => String(n).padStart(2, '0');

export function localStamp(ms: number): { date: string; hm: string } {
    const d = new Date(ms);
    return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, hm: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

export function mmss(ms: number): string {
    const sign = ms < 0 ? '-' : '';
    const total = Math.floor(Math.abs(ms) / 1000);
    return `${sign}${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

export function slug(title: unknown): string {
    const s = String(title ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    return s || 'untitled';
}

// Corrupt databases have shown stray rows (other tables' records read back as meetings) whose start_time is
// TEXT. SQLite sorts TEXT above every integer, so they would be "newest": skip them, loudly.
export const skippedNote = (n: number): string => `skipped ${n} malformed meeting row(s) (start_time is not an integer)`;

export const LABELS: Record<string, string> = { interviewer: 'INTERVIEWER', user: 'ME', assistant: 'ASSISTANT' };

// The app also writes every answer into the transcript as an ASSISTANT line. When its text equals an ANSWER's
// answer it is the same thing twice: drop it. ASSISTANT lines with no matching ANSWER (Live-shown answers) stay.
export function dropDuplicatedAssistantLines(transcripts: any[], interactions: any[]): { kept: any[]; dropped: number } {
    const answers = new Set(interactions.map((a: any) => (a.ai_response ?? '').trim()).filter(Boolean));
    const kept = transcripts.filter((t: any) => !(t.speaker === 'assistant' && answers.has(String(t.content).trim())));
    return { kept, dropped: transcripts.length - kept.length };
}

// The metadata_json of an answer's usage row; null when it has nothing to say.
export function answerMetadata(u: { type?: string; answeredBy?: string | null; shown?: boolean; turn?: number }): string | null {
    if (u.type !== 'assist' || (u.answeredBy === undefined && u.shown === undefined)) return null;
    return JSON.stringify({ answeredBy: u.answeredBy, shown: u.shown, turn: u.turn });
}

// ` (shown)` / ` (hidden)`: whether the candidate saw this answer; nothing when the row does not say.
function shownNote(metadataJson: unknown): string {
    if (typeof metadataJson !== 'string') return '';
    try {
        const shown = JSON.parse(metadataJson)?.shown;
        return typeof shown === 'boolean' ? (shown ? ' (shown)' : ' (hidden)') : '';
    } catch { return ''; }
}

// ` by <model>` when the raw metadata_json is an object naming the model that wrote the answer; an array (items), null, a non-JSON value
// or an object without it: nothing (these rows are read raw, so the JSON is parsed here).
function answeredByNote(metadataJson: unknown): string {
    if (typeof metadataJson !== 'string') return '';
    try {
        const p = JSON.parse(metadataJson);
        return p && typeof p === 'object' && !Array.isArray(p) && typeof p.answeredBy === 'string' && p.answeredBy ? ` by ${p.answeredBy}` : '';
    } catch { return ''; }
}

export function buildTimeline(meeting: any, transcripts: any[], interactions: any[]): string[] {
    const items = [
        ...transcripts.map((t: any, i: number) => ({ t: t.timestamp_ms, order: 0, seq: i, kind: 't', row: t })),
        ...interactions.map((a: any, i: number) => ({ t: a.timestamp, order: 1, seq: i, kind: 'a', row: a })),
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
        return `[${off}] ANSWER [${a.type}]${answeredByNote(a.metadata_json)}${shownNote(a.metadata_json)}${q}\n${body}`;
    });
}

// The instant a verbal-diag line was written, or null for a continuation line (no leading timestamp).
export function diagLineTime(line: string): number | null {
    const m = /^\[?(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\]?/.exec(line);
    return m ? Date.parse(m[1]) : null;
}

// Lines inside [start - DIAG_BEFORE_MS, start + duration + DIAG_AFTER_MS]. A line without a leading timestamp
// continues the previous message: it follows that line's fate.
export function sliceDiagLines(lines: string[], startMs: number, durationMs: number): string[] {
    const from = startMs - DIAG_BEFORE_MS;
    const to = startMs + durationMs + DIAG_AFTER_MS;
    let inWindow = false;
    return lines.filter((line) => {
        const t = diagLineTime(line);
        if (t !== null) inWindow = t >= from && t <= to;
        return inWindow;
    });
}

export function interviewFolderName(startMs: number, title: unknown): string {
    const s = localStamp(startMs);
    return `${s.date}_${s.hm.replace(':', '')}_${slug(title)}`;
}

export function renderInterviewMarkdown(a: {
    meeting: any; transcripts: any[]; interactions: any[]; integrity: string; skipped: number; logs: InterviewLogsInfo;
}): string {
    const { meeting, transcripts, interactions, integrity, skipped, logs } = a;
    const s = localStamp(meeting.start_time);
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
    return header.join('\n') + timeline.join('\n\n') + '\n';
}

export function renderInterviewJson(a: { meeting: any; transcripts: any[]; interactions: any[]; integrity: string }): string {
    return JSON.stringify({ meeting: a.meeting, transcripts: a.transcripts, interactions: a.interactions, integrity: a.integrity }, null, 2);
}
