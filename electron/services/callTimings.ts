/**
 * Per-call timing summary: one row per hands-free answer (times, writer and backup reasons; never any text), written to one JSON
 * file per meeting at the autosave moment and at the meeting's end. Everything here is synchronous bookkeeping: nothing is awaited
 * on the answer path, and a failure is logged once and ignored. NATIVELY_CALL_TIMINGS=0 builds no recorder at all.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { MeetingLifecycleListener } from '../MeetingPersistence';
import type { InterviewerTurn } from './interviewerTurn';
import { answerContext } from '../llm/promptCapture';
import { switchOn } from './turnFeed';

export const CALL_TIMINGS_ENV = 'NATIVELY_CALL_TIMINGS';
export const callTimingsEnabled = (env: Record<string, string | undefined> = process.env): boolean => switchOn(CALL_TIMINGS_ENV, env);
export const describeCallTimingsAtStartup = (env: Record<string, string | undefined> = process.env): string => `[Main] call timings: ${callTimingsEnabled(env) ? 'on' : 'off'}`;

const SLOW_MS = 5_000;

export type Writer = '4 Live' | 'gemini-3.5-flash-lite' | 'gemini-3.1-flash-lite' | 'qwen-local' | 'other';
export type BackupWhy = 'trigger' | 'front-error' | 'front-empty' | 'qwen-back-dead' | 'mid-answer';
export type QwenWhy = 'stall' | 'both-failed' | 'breaker';
/** `firstWord`: decision to first word, used when the asking time is not known and it cannot be split. */
export type Step = 'deciding' | 'asking' | 'waiting' | 'firstWord';

export interface TimingRow {
    id: number;
    voiceStoppedAt: number | null;
    finalAt: number | null;
    decidedAt: number;
    /** When the answer queue started it. */
    startedAt: number | null;
    queueWaitMs: number | null;
    askedAt: number | null;
    firstShownAt: number | null;
    finishedAt: number | null;
    writer: Writer | null;
    backup: BackupWhy | null;
    qwen: QwenWhy | null;
    /** The pipeline's answer was a failure and 4 Live was not what the user saw. */
    failed: boolean;
    /** Version 2: this turn's queued answer was merged into turn `into`; that row is the answer's, and this one counts in nothing. */
    into?: number;
}

export interface Stat { count: number; p50: number | null; p90: number | null }
export interface TimingSummary {
    answers: number;
    /** Answers that reached the screen and did not fail. */
    shown: number;
    failed: number;
    /** Started, no text on screen, no failure. */
    neverShown: number;
    over5s: number;
    steps: Record<Step | 'total' | 'wordsFinal' | 'queue' | 'answering', Stat>;
    writers: Record<string, number>;
    /** `atMs`: into the meeting, when the interviewer's voice stopped. */
    slow: Array<{ atMs: number; totalMs: number; step: Step | null; stepMs: number | null }>;
}

/**
 * The times the turn machine holds for turn `turnId`. A voice stop counts only if the VAD measured it: the voice is off, and it is
 * not `assumedStopAt`, the stop Version 2's spotter gives the machine under noise (a follower can inherit that one too).
 */
export function decisionTimes(turn: Pick<InterviewerTurn, 'snapshot' | 'speechEnd' | 'finalAt'>, turnId: number, assumedStopAt: number | null): { voiceStoppedAt: number | null; finalAt: number | null } {
    const snap = turn.snapshot();
    if (snap.id !== turnId) return { voiceStoppedAt: null, finalAt: null };
    const end = snap.speaking ? null : turn.speechEnd();
    const finalAt = turn.finalAt();
    // A follower whose own speech the VAD missed still holds its leader's stop; words more than 3 s later are not the tail of that speech (slowest Deepgram reply in 14 flights: 1.84 s).
    const leaders = !!snap.follows && end !== null && finalAt !== null && finalAt - end.at > 3000;
    return { voiceStoppedAt: end?.src === 'vad' && end.at !== assumedStopAt && !leaders ? end.at : null, finalAt };
}

/** null when either end is missing or the difference is impossible (negative): never guessed. */
const span = (from: number | null, to: number | null): number | null => from === null || to === null || to < from ? null : to - from;

/** A 4 Live answer was not asked of the main model: what the pipeline did beside it says nothing about its wait. */
const stepsOf = (r: TimingRow): Record<Step | 'total', number | null> => {
    const first = r.failed ? null : r.firstShownAt;   // a failure text is not the answer's first word
    const asked = r.writer === '4 Live' ? null : r.askedAt;
    const asking = span(r.decidedAt, asked);
    const waiting = span(asked, first);
    return {
        deciding: span(r.voiceStoppedAt, r.decidedAt),
        asking,
        waiting,
        firstWord: asking === null || waiting === null ? span(r.decidedAt, first) : null,
        total: span(r.voiceStoppedAt, first),
    };
};

/** Nearest rank. */
function stat(values: Array<number | null>): Stat {
    const v = values.filter((x): x is number => x !== null).sort((a, b) => a - b);
    const at = (q: number): number | null => v.length ? v[Math.ceil(q * v.length) - 1] : null;
    return { count: v.length, p50: at(0.5), p90: at(0.9) };
}

export function summarizeTimings(all: TimingRow[], startMs: number): TimingSummary {
    const rows = all.filter((r) => r.into === undefined);
    const steps = rows.map(stepsOf);
    const writers: Record<string, number> = {};
    const shown = rows.filter((r) => !r.failed && r.firstShownAt !== null);
    for (const r of shown) writers[r.writer ?? 'unknown'] = (writers[r.writer ?? 'unknown'] ?? 0) + 1;
    const slow: TimingSummary['slow'] = [];
    rows.forEach((r, i) => {
        const { total, ...parts } = steps[i];
        if (total === null || total <= SLOW_MS) return;
        // The biggest step is named only when the measured ones add up to the total: else the unmeasured part may be the biggest.
        const measured = (Object.keys(parts) as Step[]).filter((k) => parts[k] !== null);
        let step: Step | null = null;
        if (measured.reduce((sum, k) => sum + parts[k]!, 0) === total) for (const k of measured) if (step === null || parts[k]! > parts[step]!) step = k;
        slow.push({ atMs: r.voiceStoppedAt! - startMs, totalMs: total, step, stepMs: step === null ? null : parts[step] });
    });
    return {
        answers: rows.length,
        shown: shown.length,
        failed: rows.filter((r) => r.failed).length,
        neverShown: rows.filter((r) => !r.failed && r.firstShownAt === null && r.startedAt !== null).length,
        over5s: slow.length,
        steps: {
            deciding: stat(steps.map((s) => s.deciding)),
            asking: stat(steps.map((s) => s.asking)),
            waiting: stat(steps.map((s) => s.waiting)),
            firstWord: stat(steps.map((s) => s.firstWord)),
            total: stat(steps.map((s) => s.total)),
            wordsFinal: stat(rows.map((r) => span(r.voiceStoppedAt, r.finalAt))),
            queue: stat(rows.map((r) => r.queueWaitMs)),
            answering: stat(rows.map((r) => r.failed ? null : span(r.firstShownAt, r.finishedAt))),
        },
        writers,
        slow,
    };
}

/** A meeting id is a UUID: anything else never becomes a path. */
const fileOf = (dir: string, meetingId: string): string | null => /^[0-9a-f-]+$/i.test(meetingId) ? path.join(dir, `${meetingId}.json`) : null;

/** The stored summary of a meeting; null when there is no readable timing file. */
export function readCallTimings(dir: string, meetingId: string): TimingSummary | null {
    const file = fileOf(dir, meetingId);
    if (!file) return null;
    try {
        const data = JSON.parse(fs.readFileSync(file, 'utf8'));
        return data?.schema === 1 && data.summary ? data.summary : null;
    } catch {
        return null;
    }
}

export function deleteCallTimings(dir: string, meetingId: string): void {
    const file = fileOf(dir, meetingId);
    if (!file) return;
    try { fs.rmSync(file, { force: true }); } catch (err) { console.warn(`[CallTimings] delete failed: ${(err as Error)?.message}`); }
}

/** Every meeting's file (the database was flushed). Only this module's own files. */
export function clearCallTimings(dir: string): void {
    try {
        for (const name of fs.readdirSync(dir)) if (/\.json(\.tmp)?$/.test(name)) fs.rmSync(path.join(dir, name), { force: true });
    } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn(`[CallTimings] clear failed: ${(err as Error)?.message}`);
    }
}

export interface CallTimingsDeps {
    dir: string;
    now(): number;
    /** The run's switches, as the archive manifest records them. */
    setup?(): Record<string, unknown>;
    log?(line: string): void;
}

export function createCallTimings(deps: CallTimingsDeps) {
    let meeting: { id: string; startMs: number } | null = null;
    const rows = new Map<number, TimingRow>();
    const shownBy = new Map<number, 'live' | 'pipeline'>();
    const models = new Map<number, string>();
    let failed = false;

    const guard = (fn: () => void): void => {
        try { fn(); } catch (err) {
            if (failed) return;
            failed = true;
            (deps.log ?? console.warn)(`[CallTimings] failed, ignored from here on in the log: ${(err as Error)?.message ?? String(err)}`);
        }
    };
    const edit = (turn: number | null | undefined, fn: (r: TimingRow) => void): void => guard(() => {
        const r = turn == null ? undefined : rows.get(turn);
        if (r) fn(r);
    });

    const writerOf = (r: TimingRow): Writer | null => {
        if (shownBy.get(r.id) === 'live') return r.writer;
        const m = models.get(r.id);
        if (!m) return null;
        return m === 'gemini-3.5-flash-lite' || m === 'gemini-3.1-flash-lite' || m === 'qwen-local' ? m : 'other';
    };

    const write = (): void => guard(() => {
        if (!meeting || rows.size === 0) return;
        const file = fileOf(deps.dir, meeting.id);
        if (!file) return;
        const all = [...rows.values()].map((r) => ({ ...r, writer: writerOf(r) }));
        fs.mkdirSync(deps.dir, { recursive: true });
        fs.writeFileSync(file + '.tmp', JSON.stringify({ schema: 1, meetingId: meeting.id, startTimeMs: meeting.startMs, setup: deps.setup?.() ?? null, summary: summarizeTimings(all, meeting.startMs), rows: all }));
        fs.renameSync(file + '.tmp', file);
    });

    const open = (id: string, startMs: number): void => {
        meeting = { id, startMs };
        rows.clear(); shownBy.clear(); models.clear();
    };
    const close = (): void => { meeting = null; rows.clear(); shownBy.clear(); models.clear(); };

    return {
        // Meeting lifecycle (MeetingLifecycleListener). All synchronous: a quit cannot wait.
        started(meetingId: string, startMs: number): void { open(meetingId, startMs); },
        rotated(_old: string, newMeetingId: string, newStartMs: number): void { write(); open(newMeetingId, newStartMs); },
        stopped(_meetingId: string, _durationMs: number): void { write(); close(); },
        discarded(meetingId: string): void { close(); deleteCallTimings(deps.dir, meetingId); },
        saved(_meetingId: string): void { /* written at stop */ },
        quitting(_meetingId: string): void { write(); close(); },
        autosaved(_meetingId: string): void { write(); },

        // The answer path. A second decision for the same turn is a replacement: the row starts again.
        decided(turn: number, t: { voiceStoppedAt: number | null; finalAt: number | null }): void {
            guard(() => {
                if (!meeting) return;
                shownBy.delete(turn); models.delete(turn);
                rows.set(turn, { id: turn, voiceStoppedAt: t.voiceStoppedAt, finalAt: t.finalAt, decidedAt: deps.now(), startedAt: null, queueWaitMs: null, askedAt: null, firstShownAt: null, finishedAt: null, writer: null, backup: null, qwen: null, failed: false });
            });
        },
        /** Version 2 (R4): turn `turn`'s answer, still waiting in the queue, was merged into turn `into`. */
        mergedInto(turn: number, into: number): void { edit(turn, (r) => { if (r.startedAt === null) r.into = into; }); },
        answerStarted(turn: number | null | undefined): void {
            edit(turn, (r) => { if (r.startedAt === null) { r.startedAt = deps.now(); r.queueWaitMs = r.startedAt - r.decidedAt; } });
        },
        asked(turn: number | null | undefined): void { edit(turn, (r) => { r.askedAt ??= deps.now(); }); },
        backup(turn: number | null | undefined, why: BackupWhy): void { edit(turn, (r) => { r.backup ??= why; }); },
        qwen(turn: number | null | undefined, why: QwenWhy): void { edit(turn, (r) => { r.qwen ??= why; }); },
        /** The model that wrote the pipeline's answer (the engine's answeredBy). */
        writtenBy(turn: number | null | undefined, model: string | null | undefined): void {
            edit(turn, (r) => { if (model) models.set(r.id, model); });
        },
        /** The pipeline's answer failed. When 4 Live was shown, the user saw an answer all the same. */
        failed(turn: number | null | undefined): void { edit(turn, (r) => { r.failed = shownBy.get(r.id) !== 'live'; }); },
        /** Answer text reached the screen; `final` is the whole answer. A turn is named by whoever was shown first. */
        shown(turn: number, origin: 'live' | 'pipeline' | undefined, liveModel: string, final: boolean): void {
            edit(turn, (r) => {
                const at = deps.now();
                if (r.firstShownAt === null) {
                    r.firstShownAt = at;
                    shownBy.set(r.id, origin === 'live' ? 'live' : 'pipeline');
                    if (origin === 'live') r.failed = false;
                    if (origin === 'live') r.writer = liveModel === 'gemini-4-live' ? '4 Live' : 'other';
                }
                if (final) r.finishedAt = at;
            });
        },
    };
}

export type CallTimings = ReturnType<typeof createCallTimings>;

// The recorder main.ts built, for the places deep in the answer path. The turn comes from the engine's answer context.
let active: CallTimings | null = null;
export const setActiveCallTimings = (t: CallTimings | null): void => { active = t; };
export const activeCallTimings = (): CallTimings | null => active;
/** The hooks bound to the answer being written now: taken once on the answer path, safe to call from a later timer. */
export function answerTimings() {
    const turn = answerContext.getStore()?.turn;
    return {
        asked: (): void => active?.asked(turn),
        backup: (why: BackupWhy): void => active?.backup(turn, why),
        qwen: (why: QwenWhy): void => active?.qwen(turn, why),
    };
}

/** MeetingPersistence holds one lifecycle listener: this is one, over several. A listener that throws does not stop the next. */
export function fanOut(listeners: MeetingLifecycleListener[], log: (line: string) => void = console.warn): MeetingLifecycleListener {
    const each = (fn: (l: MeetingLifecycleListener) => void): void => {
        for (const l of listeners) {
            try { fn(l); } catch (err) { log(`[MeetingLifecycle] listener failed: ${(err as Error)?.message ?? String(err)}`); }
        }
    };
    return {
        started: (id, at) => each((l) => l.started(id, at)),
        rotated: (a, b, at) => each((l) => l.rotated(a, b, at)),
        stopped: (id, ms) => each((l) => l.stopped(id, ms)),
        discarded: (id) => each((l) => l.discarded(id)),
        saved: (id) => each((l) => l.saved(id)),
        quitting: (id) => each((l) => l.quitting(id)),
        autosaved: (id) => each((l) => l.autosaved?.(id)),
    };
}
