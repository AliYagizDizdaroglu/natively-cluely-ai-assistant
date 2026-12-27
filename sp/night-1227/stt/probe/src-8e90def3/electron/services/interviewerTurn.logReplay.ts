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
    classifies: { at: number; finals: number; verdict: 'question' | 'not-a-question' | null; returnAt: number | null; rule?: { verdict: 'question' | 'not-a-question'; returnAt: number } }[];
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
    /**
     * Version 2 replay (optional, same reason): the `turn: declined` lines, main's late-report drops, the times of the interviewer's
     * interims, every answer Groq gave (a null one is not listed) and the time of its first 429. `classifies[].rule` is the text
     * rule's own verdict, on a classify Groq answered with null.
     */
    declines?: { at: number; finals: number; turn: number }[];
    lateReports?: { at: number; voiceMs: number; sinceAnswerMs: number }[];
    interims?: number[];
    groq?: { issuedAt: number; ms: number; detected: boolean; confidence: number; qLen: number }[];
    rateLimitedAt?: number | null;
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
        const iss = issueOf(issued, c.at);
        const ret = iss === undefined ? undefined : returned.find((x) => Math.abs(x.at - x.ms - iss) <= 10);
        ev.classifies.push({ at: c.at, finals: c.finals, verdict: ret ? (ret.detected ? 'question' : 'not-a-question') : null, returnAt: ret ? ret.at : null });
    }
    parseBundle2Fields(lines, ev);
    parseVersion2Fields(lines, ev);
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

/** The classify's own detector call is the first "detect issued" at, or within 30 ms after, its line. */
const issueOf = (issued: number[], classifyAt: number): number | undefined => issued.find((t) => t >= classifyAt - 2 && t <= classifyAt + 30);

/** A third pass, see LogEvents. One detection is in flight at a time, so the rule's line after a null return belongs to that return. */
function parseVersion2Fields(lines: string[], ev: LogEvents): void {
    ev.declines = []; ev.lateReports = []; ev.interims = []; ev.groq = []; ev.rateLimitedAt = null;
    const issued: number[] = [];
    const ruled: { issuedAt: number; at: number; verdict: 'question' | 'not-a-question' }[] = [];
    let nullAt: number | null = null;   // the issue time of a null return whose rule line has not come yet
    for (const line of lines) {
        const m = TS.exec(line);
        if (!m) continue;
        const at = Date.parse(m[1]);
        let r: RegExpExecArray | null;
        if (/\[QD-timing\] detect issued/.test(line)) issued.push(at);
        else if ((r = /\[QD-timing\] detect returned \+(\d+)ms result=(?:null|detected=(true|false) conf=([\d.]+) q\.len=(\d+))/.exec(line))) {
            const ms = Number(r[1]);
            const iss = [...issued].reverse().find((t) => Math.abs(at - ms - t) <= 10) ?? at - ms;
            if (r[2] === undefined) nullAt = iss;
            else ev.groq.push({ issuedAt: iss, ms, detected: r[2] === 'true', confidence: Number(r[3]), qLen: Number(r[4]) });
        } else if (nullAt !== null && (r = /\[QuestionDetector\] degraded: (no chip \(|rule=)/.exec(line))) {
            ruled.push({ issuedAt: nullAt, at, verdict: r[1] === 'rule=' ? 'question' : 'not-a-question' });
            nullAt = null;
        } else if ((r = /\[Main\] turn: declined finals=(\d+) turn=(\d+)/.exec(line))) ev.declines.push({ at, finals: Number(r[1]), turn: Number(r[2]) });
        else if ((r = /\[Main\] dispatch: drop .* reason=late-report voiceMs=(\d+) sinceAnswerMs=(\d+) /.exec(line))) ev.lateReports.push({ at, voiceMs: Number(r[1]), sinceAnswerMs: Number(r[2]) });
        else if (/\[DeepgramStreaming\] Transcript event — isFinal=false, text=".*\S.*"$/.test(line)) ev.interims.push(at);
        else if (/\[GroqDetectionClient\] Rate limited \(429/.test(line)) ev.rateLimitedAt ??= at;
    }
    for (const c of ev.classifies) {
        const iss = issueOf(issued, c.at);
        const rule = iss === undefined ? undefined : ruled.find((x) => x.issuedAt === iss);
        if (rule && c.verdict === null) c.rule = { verdict: rule.verdict, returnAt: rule.at };
    }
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
    /** followers that send nothing (follow-empty, follow-repeat): not in `decisions` */
    silent: number;
    /** the open turn's id at every classify and dispatch decision (the router arbiter pairs a dispatch with the id it was opened under) */
    turnIds: { at: number; kind: 'classify' | 'dispatch'; id: number | null }[];
}

type Static =
    | { at: number; order: 0; type: 'stop' }
    | { at: number; order: 0; type: 'voice'; on: boolean }
    | { at: number; order: 1; type: 'final'; text: string }
    | { at: number; order: 2; type: 'mark'; source: 'live' | 'whisper'; text: string }
    | { at: number; order: 2; type: 'stale'; source: 'live' | 'whisper'; text: string; anchor?: string };

/** The defaults are the reader's first use (revive only, Groq's verdicts only). The app runs revive, seal and rescue. */
export interface ReplayOptions {
    revive: boolean;
    seal?: boolean;
    rescue?: boolean;
    /** Where the recorded run's Groq gave no answer, use the text rule's recorded verdict. */
    textRule?: boolean;
    /** The machine's own constants. The synthetic voice stop stays at the default gate, so two machines see one event stream. */
    constants?: typeof DEFAULT_TURN_CONSTANTS;
    /** Another build of the turn machine (old source against new). */
    create?: typeof createInterviewerTurn;
    /** Feed the VAD-off instant behind each recorded `turn: gate=` line as a voice stop too (without them some replacements are not replayed). */
    gateOffs?: boolean;
    /** Version 2 step 2: the machine's split option on, and a follower admitted as main admits it. */
    split?: boolean;
    /** Feed ALL recorded detections (marks and dropped ones) through the duplicate check instead of the marks alone; counts what differs from the run. */
    rawFeed?: { extraMarks: { at: number; source: string; was?: string }[]; extraDrops: unknown[]; late: number };
}

export function replayLogEvents(ev: LogEvents, opts: ReplayOptions): ReplayResult {
    const c = DEFAULT_TURN_CONSTANTS;
    const turn = (opts.create ?? createInterviewerTurn)(opts.constants ?? c, undefined, { revive: opts.revive, seal: opts.seal, rescue: opts.rescue, ...(opts.split ? { split: () => true } : {}) });
    const statics: Static[] = [];
    for (const k of ev.classifies) statics.push({ at: k.at - c.gateMs, order: 0, type: 'stop' });
    if (opts.gateOffs) for (const at of ev.gateOffs ?? []) statics.push({ at, order: 0, type: 'stop' });
    for (const v of ev.voice) statics.push({ at: v.at, order: 0, type: 'voice', on: v.on });
    for (const f of ev.finals) statics.push({ at: f.at, order: 1, type: 'final', text: f.text });
    if (opts.rawFeed) { for (const x of ev.raws ?? []) if (x.kind === 'mark' || /stale-mark|late-echo/.test(x.reason ?? '')) (statics as any[]).push({ at: x.at, order: 2, type: 'raw', raw: x }); }
    else for (const m of ev.marks) statics.push({ at: m.at, order: 2, type: 'mark', source: m.source, text: m.text });
    if (opts.rescue && !opts.rawFeed) for (const x of ev.raws ?? []) if (x.reason === 'stale-mark') statics.push({ at: x.at, order: 2, type: 'stale', source: x.source, text: x.text, anchor: x.anchor });
    statics.sort((a, b) => a.at - b.at || a.order - b.order);

    const decisions: ReplayResult['decisions'] = [];
    const outcomes: ReplayResult['outcomes'] = [];
    let unrecorded = 0, drops = 0, silent = 0;
    const unrecordedAt: number[] = [];
    const turnIds: ReplayResult['turnIds'] = [];
    let clock = statics[0]?.at ?? 0;
    const dedup = new ChipDeduper({ now: () => clock });
    const pending: { at: number; verdict: 'question' | 'not-a-question'; turn: number; finals: number; live: number }[] = [];

    const ids = new Map<number, number | undefined>();
    let answeredTurn: number | null = null;
    const settle = () => {
        for (let g = 0; g < 8; g++) {
            const d = turn.tick(clock);
            if (d.kind === 'idle' || d.kind === 'hold') break;
            if (d.kind === 'classify' || d.kind === 'dispatch') turnIds.push({ at: clock, kind: d.kind, id: turn.snapshot().id });
            if (d.kind === 'classify') {
                const rec = ev.classifies.find((k) => Math.abs(k.at - clock) <= 300 && k.finals === d.finals);
                const said = opts.textRule && rec && !rec.verdict && rec.rule ? rec.rule : rec;
                if (said) { if (said.verdict && said.returnAt !== null) pending.push({ at: said.returnAt, verdict: said.verdict, turn: d.turn, finals: d.finals, live: d.live }); }
                else { unrecorded++; unrecordedAt.push(clock); }
                pending.sort((a, b) => a.at - b.at);
                continue;
            }
            if (d.kind === 'dispatch') {
                const id = turn.snapshot().id!;
                if (d.follows && d.follows.why !== 'sent') { turn.answerDue(id, clock); silent++; continue; }
                const candidate = { question: d.text, source: d.fromLive ? 'live' as const : 'whisper' as const, ...(opts.rawFeed ? { anchor: d.text } : {}) };
                // As main: a follower whose leader was never answered keeps the duplicate check.
                const r = d.follows && answeredTurn === d.follows.turn ? dedup.admitFollower(candidate) : dedup.admit(candidate);
                if (r.admitted) { answeredTurn = id; dedup.markAnswered(r.id); ids.set(id, r.id); turn.answerDue(id, clock); decisions.push({ at: clock, d }); } else drops++;
                continue;
            }
            if (opts.rawFeed && d.kind === 'supersede') { const id = turn.snapshot().id!; if (ids.has(id)) { dedup.extend(ids.get(id), d.text); turn.answerDue(id, clock); } }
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
        else if ((e as any).type === 'raw') {
            const x = (e as any).raw; const f = opts.rawFeed!;
            const dup = dedup.answeredDuplicate({ question: x.text, source: x.source, anchor: x.anchor });
            if (dup) { if (x.kind === 'mark') f.extraDrops.push({ at: x.at, source: x.source, reason: dup.reason }); if (dup.reason === 'stale-mark') { if (x.source === 'whisper') turn.rescue(x.at, x.text); else if (x.anchor) turn.rescueLive(x.at, x.anchor, x.text); } }
            else { if (x.kind === 'drop') f.extraMarks.push({ at: x.at, source: x.source, was: x.reason });
                if (x.source === 'live' && turn.lateReport(x.at)) f.late++;
                else { if (x.source === 'live') turn.liveClaim(x.text, x.at); turn.detected(x.source, x.at, undefined, undefined, undefined, undefined, x.text); } }
        }
        else if (e.type === 'stale') { if (e.source === 'whisper') turn.rescue(e.at, e.text); else if (e.anchor) turn.rescueLive(e.at, e.anchor, e.text); }
        else {
            if (e.source === 'live') turn.liveClaim(e.text, e.at);
            const o = turn.detected(e.source, e.at, undefined, undefined, undefined, undefined, e.text);
            if (o) outcomes.push({ at: e.at, o });
        }
        settle();
    }
    runTimers(clock + 60_000);
    return { decisions, outcomes, unrecorded, unrecordedAt, drops, silent, turnIds };
}
