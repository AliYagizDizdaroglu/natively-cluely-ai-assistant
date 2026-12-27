/**
 * Replays a recorded natively_debug.log through the interviewer-turn machine (test support, no I/O).
 *
 * What a log carries: the interviewer finals, the detections that reached the machine (`dispatch: mark`
 * lines, already past main's F3/S3/small-talk guards), and each `turn: classify` call with the
 * detector's answer to it. What it does NOT carry: the VAD's transitions (spec R2-RECHECK §5, "not
 * shown"). Stand-ins: Deepgram's speech-started (vad=true) / utterance-end (vad=false) lines, and a
 * synthetic voice stop `gateMs` before each recorded classify (the earliest the recorded run can have
 * been quiet). The same stream feeds both arms of a comparison. Checked 2026-10-28: with the flag off
 * it loses RH19 (2026-10-26T17-33-25) and RE14 (2026-10-28T06-03-05), as those runs did.
 *
 * A classify the machine asks for that the recorded run never made (the replay's quiet falls at a
 * different time than the real VAD's, or a re-arm after a rejoin, which only the revive flag produces)
 * has no recorded answer: it is never answered, and counted in `unrecorded`/`unrecordedAt`.
 */
import { createInterviewerTurn, DEFAULT_TURN_CONSTANTS, type TurnDecision, type DetectedOutcome } from './interviewerTurn';
import { ChipDeduper } from './ChipDeduper';

export interface LogEvents {
    finals: { at: number; text: string }[];
    marks: { at: number; source: 'live' | 'whisper'; text: string }[];
    classifies: { at: number; finals: number; verdict: 'question' | 'not-a-question' | null; returnAt: number | null }[];
    /** Deepgram's speech-started (VAD on at that moment) and utterance-end (VAD off) lines: the nearest thing the log has to the VAD. */
    voice: { at: number; on: boolean }[];
    /**
     * Bundle-2 B0 (optional, so RP1/RP1b/RP3 fixtures without them replay unchanged):
     * (a) every Deepgram speech-started / utterance-end line with the energy VAD's state at that moment;
     * (b) `gateOffs`: the VAD-off instant behind each `turn: gate=N` line (the line's time minus N);
     * (c) `raws`: the RAW detection stream, every `dispatch: mark` and every auto-branch `dispatch: drop` (fragment, smalltalk, late-final, stale-mark, late-echo), text kept in memory only;
     * (d) `recorded`: each recorded dispatch/supersede with its first-visible proxy and its answer end.
     */
    speechStarts?: { at: number; vad: 'true' | 'false' | 'na' }[];
    utteranceEnds?: { at: number; vad: 'true' | 'false' | 'na' }[];
    gateOffs?: number[];
    raws?: RawDetection[];
    recorded?: RecordedDispatch[];
}

export interface RawDetection { at: number; kind: 'mark' | 'drop'; source: 'live' | 'whisper'; text: string; anchor?: string; reason?: 'fragment' | 'smalltalk' | 'late-final' | 'stale-mark' | 'late-echo' | 'late-echo-paraphrase' }
export interface RecordedDispatch {
    at: number; kind: 'dispatch' | 'supersede'; finals: number; text: string; replaces?: string; turnId: number | null;
    /** the first visible token: the hedge's `won by` line, or the Live answer shown (q_at + live_first_ms), whichever came first; null when neither was logged */
    firstVisibleAt: number | null;
    endAt: number | null; endKind: 'completed' | 'aborted' | 'failed' | null;
}

const TS = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) /;
const QUOTED = '("(?:[^"\\\\]|\\\\.)*")';
const jsonStr = (s: string): string | null => { try { return JSON.parse(s); } catch { return null; } };
const MARK_RE = new RegExp(`\\[Main\\] dispatch: mark source=(live|whisper) anchor=${QUOTED} verdict=(\\S+) question=${QUOTED}\\s*$`);
const DROP_RE = new RegExp(`\\[Main\\] dispatch: drop source=(live|whisper) anchor=${QUOTED} verdict=(\\S+)(?: reason=(\\S+))?(?: age=\\d+)? question=${QUOTED}\\s*$`);
const DROP_REASONS = new Set(['fragment', 'smalltalk', 'late-final', 'stale-mark', 'late-echo', 'late-echo-paraphrase']);

export function parseRunLog(log: string): LogEvents {
    const lines = log.split(/\r?\n/);
    const ev: LogEvents = { finals: [], marks: [], classifies: [], voice: [] };
    const issued: number[] = [];
    const returned: { at: number; ms: number; detected: boolean }[] = [];
    const rawClassifies: { at: number; finals: number }[] = [];
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const m = TS.exec(line);
        if (!m) continue;
        const at = Date.parse(m[1]);
        let r: RegExpExecArray | null;
        if ((r = /\[DeepgramStreaming\] Transcript event — isFinal=true, text="(.*)"$/.exec(line))) {
            if (r[1].trim().length === 0) continue;
            for (let j = i + 1; j < Math.min(lines.length, i + 5); j++) {
                const s = /segment-final speaker=(\w+)/.exec(lines[j]);
                if (s) { if (s[1] === 'interviewer') ev.finals.push({ at, text: r[1] }); break; }
            }
        } else if ((r = /\[Main\] dispatch: mark source=(live|whisper) .*? question=("(?:[^"\\]|\\.)*")\s*$/.exec(line))) {
            try { ev.marks.push({ at, source: r[1] as 'live' | 'whisper', text: JSON.parse(r[2]) }); } catch { /* an unparsable line is skipped, not guessed */ }
        } else if ((r = /\[Main\] turn: classify finals=(\d+) /.exec(line))) {
            rawClassifies.push({ at, finals: Number(r[1]) });
        } else if (/\[Main\] turn: deepgram speech-started vad=true/.test(line)) {
            ev.voice.push({ at, on: true });
        } else if (/\[Main\] turn: deepgram utterance-end vad=false/.test(line)) {
            ev.voice.push({ at, on: false });
        } else if (/\[QD-timing\] detect issued/.test(line)) {
            issued.push(at);
        } else if ((r = /\[QD-timing\] detect returned \+(\d+)ms result=detected=(true|false)/.exec(line))) {
            returned.push({ at, ms: Number(r[1]), detected: r[2] === 'true' });
        }
    }
    for (const c of rawClassifies) {
        // the classify's own call is the first "detect issued" at (or within 30 ms after) the classify line; its answer is the return whose elapsed time points back at that issue
        const iss = issued.find((t) => t >= c.at - 2 && t <= c.at + 30);
        const ret = iss === undefined ? undefined : returned.find((x) => Math.abs(x.at - x.ms - iss) <= 10);
        ev.classifies.push({ at: c.at, finals: c.finals, verdict: ret ? (ret.detected ? 'question' : 'not-a-question') : null, returnAt: ret ? ret.at : null });
    }
    parseBundle2Fields(lines, ev);
    return ev;
}

/** B0 (a)-(d): see LogEvents. A second pass over the same lines, so the first pass's output is byte-identical to before. */
function parseBundle2Fields(lines: string[], ev: LogEvents): void {
    ev.speechStarts = []; ev.utteranceEnds = []; ev.gateOffs = []; ev.raws = [];
    const recorded: RecordedDispatch[] = [];
    const wonBy: number[] = [];
    const liveShown = new Map<number, number>();
    const ends: { turnId: number; at: number; kind: 'completed' | 'aborted' | 'failed' }[] = [];
    let gateFinals = 0;
    let lastTurnId: number | null = null;
    for (const line of lines) {
        const m = TS.exec(line);
        if (!m) continue;
        const at = Date.parse(m[1]);
        let r: RegExpExecArray | null;
        if ((r = /\[Main\] turn: deepgram speech-started vad=(true|false|n\/a)/.exec(line))) ev.speechStarts.push({ at, vad: r[1] === 'n/a' ? 'na' : (r[1] as 'true' | 'false') });
        else if ((r = /\[Main\] turn: deepgram utterance-end vad=(true|false|n\/a)/.exec(line))) ev.utteranceEnds.push({ at, vad: r[1] === 'n/a' ? 'na' : (r[1] as 'true' | 'false') });
        else if ((r = /\[Main\] turn: gate=(\d+) finals=(\d+)/.exec(line))) { ev.gateOffs.push(at - Number(r[1])); gateFinals = Number(r[2]); }
        else if ((r = MARK_RE.exec(line))) {
            const text = jsonStr(r[4]); const anchor = jsonStr(r[2]);
            if (text !== null) ev.raws.push({ at, kind: 'mark', source: r[1] as 'live' | 'whisper', text, ...(anchor !== null ? { anchor } : {}) });
        } else if ((r = DROP_RE.exec(line))) {
            const reason = r[4] ?? (r[3] === 'fragment' || r[3] === 'late-final' ? r[3] : undefined);
            const text = jsonStr(r[5]); const anchor = jsonStr(r[2]);
            if (reason && DROP_REASONS.has(reason) && text !== null) ev.raws.push({ at, kind: 'drop', source: r[1] as 'live' | 'whisper', text, reason: reason as RawDetection['reason'], ...(anchor !== null ? { anchor } : {}) });
        } else if (/\[Main\] dispatch: answer /.test(line)) {
            const q = /question=("(?:[^"\\]|\\.)*")\s*$/.exec(line);
            recorded.push({ at, kind: 'dispatch', finals: gateFinals, text: q ? jsonStr(q[1]) ?? '' : '', turnId: null, firstVisibleAt: null, endAt: null, endKind: null });
        } else if ((r = /\[Router\] dispatch turn=(\d+) at=/.exec(line))) {
            lastTurnId = Number(r[1]);
            const last = recorded[recorded.length - 1];
            if (last && last.kind === 'dispatch' && last.turnId === null) last.turnId = lastTurnId;
        } else if ((r = /\[Main\] dispatch: supersede .*? replaces=("(?:[^"\\]|\\.)*") question=("(?:[^"\\]|\\.)*")\s*$/.exec(line))) {
            recorded.push({ at, kind: 'supersede', finals: gateFinals, text: jsonStr(r[2]) ?? '', replaces: jsonStr(r[1]) ?? '', turnId: lastTurnId, firstVisibleAt: null, endAt: null, endKind: null });
        } else if (/\[LLMHelper\] verbal hedge: won by /.test(line)) {
            wonBy.push(at);
        } else if ((r = /\[Router\] turn=(\d+) .*?live_first_ms=(\d+) .*?shown=live .*?q_at=(\d+)/.exec(line))) {
            liveShown.set(Number(r[1]), Number(r[3]) + Number(r[2]));
        } else if ((r = /\[IntelligenceEngine\] answer end turn=(\d+) kind=(completed|aborted|failed)/.exec(line))) {
            ends.push({ turnId: Number(r[1]), at, kind: r[2] as 'completed' | 'aborted' | 'failed' });
        }
    }
    for (const d of recorded) {
        if (d.kind !== 'dispatch' || d.turnId === null) continue;
        const end = ends.find((e) => e.turnId === d.turnId && e.at >= d.at);
        if (end) { d.endAt = end.at; d.endKind = end.kind; }
        const pipe = wonBy.find((t) => t >= d.at && (d.endAt === null || t <= d.endAt));
        const live = liveShown.get(d.turnId);
        const cands = [pipe, live !== undefined && live >= d.at && (d.endAt === null || live <= d.endAt + 60_000) ? live : undefined].filter((x): x is number => x !== undefined);
        d.firstVisibleAt = cands.length ? Math.min(...cands) : null;
    }
    ev.recorded = recorded;
}

export function windowEvents(ev: LogEvents, from: number, to: number): LogEvents {
    const inW = (x: { at: number }) => x.at >= from && x.at < to;
    const out: LogEvents = { finals: ev.finals.filter(inW), marks: ev.marks.filter(inW), classifies: ev.classifies.filter(inW), voice: ev.voice.filter(inW) };
    // bundle-2 fields travel with the window when the run was parsed with them
    if (ev.speechStarts) out.speechStarts = ev.speechStarts.filter(inW);
    if (ev.utteranceEnds) out.utteranceEnds = ev.utteranceEnds.filter(inW);
    if (ev.gateOffs) out.gateOffs = ev.gateOffs.filter((at) => at >= from && at < to);
    if (ev.raws) out.raws = ev.raws.filter(inW);
    if (ev.recorded) out.recorded = ev.recorded.filter(inW);
    return out;
}

export interface ReplayResult {
    /** every app-visible decision after the real ChipDeduper's admit (a dropped dispatch is counted in `drops`, not listed) */
    decisions: { at: number; d: TurnDecision }[];
    outcomes: { at: number; o: DetectedOutcome }[];
    unrecorded: number;
    unrecordedAt: number[];
    drops: number;
    /** the open turn's id at every classify and dispatch decision (the router arbiter pairs a dispatch with the id it was opened under) */
    turnIds: { at: number; kind: 'classify' | 'dispatch'; id: number | null }[];
}

type Static =
    | { at: number; order: 0; type: 'stop' }
    | { at: number; order: 0; type: 'voice'; on: boolean }
    | { at: number; order: 1; type: 'final'; text: string }
    | { at: number; order: 2; type: 'mark'; source: 'live' | 'whisper'; text: string };

export function replayLogEvents(ev: LogEvents, opts: { revive: boolean }): ReplayResult {
    const c = DEFAULT_TURN_CONSTANTS;
    const turn = createInterviewerTurn(c, undefined, { revive: opts.revive });
    const statics: Static[] = [];
    for (const k of ev.classifies) statics.push({ at: k.at - c.gateMs, order: 0, type: 'stop' });
    for (const v of ev.voice) statics.push({ at: v.at, order: 0, type: 'voice', on: v.on });
    for (const f of ev.finals) statics.push({ at: f.at, order: 1, type: 'final', text: f.text });
    for (const m of ev.marks) statics.push({ at: m.at, order: 2, type: 'mark', source: m.source, text: m.text });
    statics.sort((a, b) => a.at - b.at || a.order - b.order);

    const decisions: ReplayResult['decisions'] = [];
    const outcomes: ReplayResult['outcomes'] = [];
    let unrecorded = 0, drops = 0;
    const unrecordedAt: number[] = [];
    const turnIds: ReplayResult['turnIds'] = [];
    let clock = statics[0]?.at ?? 0;
    const dedup = new ChipDeduper({ now: () => clock });
    const pending: { at: number; verdict: 'question' | 'not-a-question'; turn: number; finals: number; live: number }[] = [];

    const settle = () => {
        for (let g = 0; g < 8; g++) {
            const d = turn.tick(clock);
            if (d.kind === 'idle' || d.kind === 'hold') break;
            if (d.kind === 'classify' || d.kind === 'dispatch') turnIds.push({ at: clock, kind: d.kind, id: turn.snapshot().id });
            if (d.kind === 'classify') {
                const rec = ev.classifies.find((k) => Math.abs(k.at - clock) <= 300 && k.finals === d.finals);
                if (rec) { if (rec.verdict && rec.returnAt !== null) pending.push({ at: rec.returnAt, verdict: rec.verdict, turn: d.turn, finals: d.finals, live: d.live }); }
                else { unrecorded++; unrecordedAt.push(clock); }
                pending.sort((a, b) => a.at - b.at);
                continue;
            }
            if (d.kind === 'dispatch') {
                const r = dedup.admit({ question: d.text, source: d.fromLive ? 'live' : 'whisper' });
                if (r.admitted) { dedup.markAnswered(r.id); decisions.push({ at: clock, d }); } else drops++;
                continue;
            }
            decisions.push({ at: clock, d });
        }
    };
    const runTimers = (until: number) => {
        for (let guard = 0; guard < 400; guard++) {
            const t = turn.nextTimerAt(clock);
            const p = pending[0]?.at;
            const next = p !== undefined && (t === null || p <= t) ? p : t;
            if (next === null || next === undefined || next > until) return;
            clock = Math.max(clock, next);
            if (p !== undefined && next === p) {
                const v = pending.shift()!;
                const o = turn.detected('whisper', clock, v.verdict, v.turn, v.finals, v.live);
                if (o) outcomes.push({ at: clock, o });
            }
            settle();
        }
    };
    for (const e of statics) {
        runTimers(e.at);
        clock = Math.max(clock, e.at);
        if (e.type === 'stop') turn.speech(false, e.at);
        else if (e.type === 'voice') turn.speech(e.on, e.at);
        else if (e.type === 'final') turn.final(e.text, e.at);
        else {
            if (e.source === 'live') turn.liveClaim(e.text, e.at);
            const o = turn.detected(e.source, e.at, undefined, undefined, undefined, undefined, e.text);
            if (o) outcomes.push({ at: e.at, o });
        }
        settle();
    }
    runTimers(clock + 60_000);
    return { decisions, outcomes, unrecorded, unrecordedAt, drops, turnIds };
}
