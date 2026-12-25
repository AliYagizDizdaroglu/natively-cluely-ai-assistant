import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { parseRunLog, replayLogEvents, type LogEvents } from './interviewerTurn.logReplay';
import { createInterviewerTurn, readsFinished, DEFAULT_TURN_CONSTANTS, type TurnDecision } from './interviewerTurn';
import { ChipDeduper } from './ChipDeduper';
import { QuestionDetector } from './QuestionDetector';
import type { Spotter, SpotIntent } from './spotter';
import { pickTurnDetection, turnDispatchInput, dropsAsLiveFragment } from './turnDispatch';
import { staleDrop } from './turnFeed';
import { isSmallTalk } from './smallTalk';
import type { DetectionResponse } from '../llm/prompts/questionDetection';

// Task 10 (design v2 section 5): what a recorded flight can prove about Version 2. Output: counts, ids and times, never text.
// REPLAY_SPOTTER is the calibration's way in: the path of a broken copy of spotter.ts, which must make runs 2 and 3 fail.
const spotterModule = (): Promise<typeof import('./spotter')> => import(/* @vite-ignore */ process.env.REPLAY_SPOTTER ?? './spotter');

// A hand-made log with a known answer for every field the reader learned for the Version 2 replay. Invented text only.
const L = (ms: number, s: string) => `${new Date(Date.UTC(2026, 0, 1, 0, 0, 0, 0) + ms).toISOString()} [LOG] ${s}`;
const T0 = Date.UTC(2026, 0, 1);
const HAND = [
    L(0, '[DeepgramStreaming] Transcript event — isFinal=false, text="alpha"'),
    L(100, '[DeepgramStreaming] Transcript event — isFinal=true, text="alpha beta gamma delta"'),
    L(101, '[Engine-timing] segment-final speaker=interviewer textLen=22'),
    // classify answered by the text rule with a "no"
    L(2000, '[Main] turn: classify finals=1 question="alpha beta gamma delta"'),
    L(2001, '[QD-timing] detect issued'),
    L(2003, '[QD-timing] detect returned +2ms result=null'),
    L(2004, '[QuestionDetector] degraded: no chip (not question-shaped): "alpha beta gamma delta"'),
    L(2005, '[Main] turn: declined finals=1 turn=7'),
    // classify answered by the text rule with a "yes"
    L(5000, '[Main] turn: classify finals=2 question="what is alpha"'),
    L(5001, '[QD-timing] detect issued'),
    L(5002, '[QD-timing] detect returned +1ms result=null'),
    L(5003, '[QuestionDetector] degraded: chip from heuristic (detector unavailable): "what is alpha"'),
    L(5004, '[QuestionDetector] degraded: rule=opener intent=verbal'),
    // a debounce detection (no classify): Groq answers
    L(7000, '[QD-timing] detect issued'),
    L(7300, '[QD-timing] detect returned +300ms result=detected=true conf=0.99 q.len=21 difficulty=easy'),
    L(8000, '[GroqDetectionClient] Rate limited (429, retry-after=864s) for model="m"'),
    L(9000, '[Main] dispatch: drop source=live anchor="a" verdict=match reason=late-report voiceMs=120 sinceAnswerMs=4500 question="b"'),
].join('\n');

describe('reader: what the Version 2 replay needs from a log', () => {
    const ev = parseRunLog(HAND);
    it('the text rule\'s verdict is tied to the classify that asked', () => {
        expect(ev.classifies.map((c) => [c.finals, c.verdict, c.rule?.verdict, c.rule && c.rule.returnAt - T0]))
            .toEqual([[1, null, 'not-a-question', 2004], [2, null, 'question', 5004]]);
    });
    it('declined lines, late-report drops, interims, Groq answers and the first 429', () => {
        expect(ev.declines).toEqual([{ at: T0 + 2005, finals: 1, turn: 7 }]);
        expect(ev.lateReports).toEqual([{ at: T0 + 9000, voiceMs: 120, sinceAnswerMs: 4500 }]);
        expect(ev.interims).toEqual([T0]);
        expect(ev.groq).toEqual([{ issuedAt: T0 + 7000, ms: 300, detected: true, confidence: 0.99, qLen: 21 }]);
        expect(ev.rateLimitedAt).toBe(T0 + 8000);
    });
    it('the rule verdicts are used only when asked for: an old comparison replays as before', () => {
        const declined = (textRule: boolean) => replayLogEvents(ev, { revive: true, textRule }).outcomes.map((o) => o.o.outcome);
        expect(declined(false)).toEqual([]);
        expect(declined(true)).toContain('declined');
    });
});

// ---- main.ts in miniature, fed from a log --------------------------------------------------------------------------------------

interface Arm {
    /** Version 2: the real spotter, and no `session` event. `groq` is what askGroq answers; null = none. */
    spotter?: { groq(turnFinals: number[], now: number): { r: DetectionResponse | null; ms: number } };
    /** 'recorded': the run's classify verdicts and marks. 'recomputed': the real QuestionDetector with a null client, and only 3.1's recorded marks. */
    rule: 'recorded' | 'recomputed';
    /** main's small-talk, fragment and already-answered guards. Off where the arm is compared with replayLogEvents, which has none. */
    guards: boolean;
    /** Calibration: the n-th mark (from any source) never reaches the machine. */
    dropMark?: number;
}
interface Sent { at: number; kind: 'dispatch' | 'supersede'; text: string; turn: number; finals: number[]; by: string }
interface Played { decisions: { at: number; d: TurnDecision }[]; sent: Sent[]; asks: { at: number; finals: number[]; allowed: boolean }[]; log: string[] }
interface Detection { question: string; intent: 'verbal' | 'coding' | 'behavioral'; source: 'live' | 'whisper'; anchor?: string; verdict: 'match' | 'paraphrase' | 'replaced' | 'unverifiable'; standIn?: true }

async function play(ev: LogEvents, arm: Arm): Promise<Played> {
    const { createSpotter } = await spotterModule();
    type Static = { at: number; order: number; run(): void };
    const statics: Static[] = [];
    const out: Played = { decisions: [], sent: [], asks: [], log: [] };
    vi.useFakeTimers();
    const quiet = [vi.spyOn(console, 'log').mockImplementation(() => {}), vi.spyOn(console, 'warn').mockImplementation(() => {})];

    const turn = createInterviewerTurn(DEFAULT_TURN_CONSTANTS, readsFinished, { revive: true, seal: true, rescue: true });
    const deduper = new ChipDeduper();
    const finalsOf = new Map<number, number[]>();   // turn id -> indices of the finals it holds
    const textFinals = new Map<string, number[]>();   // what the spotter would send Groq -> those indices
    const spotTexts = new Map<number, string[]>();
    let spotter: Spotter | null = null;
    let turnSeenId: number | null = null;
    let turnDetection: Detection | null = null;
    let turnDedupId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let marks = 0;
    const markedBy = new Map<number, string>();
    const declined = new Set<number>();   // turns the text rule has said no to
    const dropped = () => ++marks === arm.dropMark;

    const sync = () => {
        const id = turn.snapshot().id;
        if (id === turnSeenId) return;
        const prev = turnSeenId;
        turnSeenId = id; turnDetection = null; turnDedupId = undefined;
        spotter?.turnIs(prev, id, Date.now());
    };
    const tick = () => {
        if (timer) { clearTimeout(timer); timer = null; }
        sync();
        for (let i = 0; i < 8; i++) {
            const d = turn.tick(Date.now());
            if (d.kind === 'idle' || d.kind === 'hold') break;
            act(d);
        }
        const next = turn.nextTimerAt(Date.now());
        if (next !== null) timer = setTimeout(tick, Math.max(0, next - Date.now()));
    };

    const commit = (d: Extract<TurnDecision, { kind: 'dispatch' | 'supersede' }>, id: number) => {
        out.sent.push({ at: Date.now(), kind: d.kind, text: d.text, turn: id, finals: [...(finalsOf.get(id) ?? [])], by: markedBy.get(id) ?? '-' });
        out.decisions.push({ at: Date.now(), d });
    };
    const act = (d: TurnDecision) => {
        if (d.kind === 'classify') {
            const apply = (verdict: 'question' | 'not-a-question') => {
                const o = turn.detected('whisper', Date.now(), verdict, d.turn, d.finals, d.live);
                if (o && o.outcome === 'declined') { declined.add(o.turn); spotter?.ruleNo(o.turn, Date.now()); }
                if (o && o.outcome === 'revived') spotter?.marked(o.turn, 'rule', Date.now());
                tick();
            };
            if (arm.rule === 'recomputed') { void detector.detectNow(d.text).then(apply); return; }
            const rec = ev.classifies.find((k) => Math.abs(k.at - Date.now()) <= 300 && k.finals === d.finals);
            const said = rec && !rec.verdict && rec.rule ? rec.rule : rec;
            if (said?.verdict && said.returnAt !== null) setTimeout(() => apply(said.verdict!), Math.max(0, said.returnAt - Date.now()));
            return;
        }
        if (d.kind === 'close') {
            out.decisions.push({ at: Date.now(), d });
            turnDetection = null; turnDedupId = undefined;
            const prev = turnSeenId; turnSeenId = null;
            spotter?.turnIs(prev, null, Date.now());
            return;
        }
        if (d.kind !== 'dispatch' && d.kind !== 'supersede') return;
        const id = turn.snapshot().id!;
        const input = turnDispatchInput(turnDetection ?? { question: d.text, intent: 'verbal', source: 'whisper', anchor: d.text, verdict: 'match' }, d, id);
        spotter?.joinsTurn(id);
        spotter?.dispatched(id, Date.now());
        const answered = () => { turn.answerDue(id, Date.now()); spotter?.answered(id, Date.now()); commit(d, id); };
        if (d.kind === 'supersede' && turnDedupId !== undefined) { deduper.extend(turnDedupId, d.text); answered(); return; }
        if (arm.guards && (dropsAsLiveFragment(input) || isSmallTalk(input.question))) return;
        // without guards: what replayLogEvents admits
        const r = deduper.admit(arm.guards ? { question: input.question, source: input.source, anchor: input.anchor } : { question: d.text, source: d.fromLive ? 'live' : 'whisper' });
        if (!r.admitted) return;
        turnDedupId = r.id; deduper.markAnswered(r.id!); answered();
    };

    /** main's mark block. A recorded mark is already past the guards; a recomputed chip is not. */
    const mark = (d: Detection, recorded: boolean) => {
        const now = Date.now();
        if (arm.guards && !recorded) {
            if (isSmallTalk(d.question)) return;
            const dup = deduper.answeredDuplicate({ question: d.question, source: d.source, anchor: d.anchor });
            if (dup) { if (dup.reason === 'stale-mark' && staleDrop(turn, d, true, now, () => {}).tick) { sync(); tick(); } return; }
        }
        if (dropped()) return;
        if (d.source === 'live') { spotter?.report31(d.verdict, now); turn.liveClaim(d.question, now); }
        turn.detected(d.source, now, undefined, undefined, undefined, undefined, d.question);
        sync();
        const verified = d.verdict === 'match' || d.verdict === 'paraphrase';
        turnDetection = turnDetection?.standIn && verified ? d : pickTurnDetection(turnDetection, d);
        const id = turn.snapshot().id;
        if (id !== null) { markedBy.set(id, markedBy.get(id) ?? (d.source === 'live' ? '3.1' : 'rule')); spotter?.marked(id, d.source === 'live' ? '3.1' : 'rule', now); }
        tick();
    };

    const detector = new QuestionDetector({
        client: { detect: async () => null },
        snapshotProvider: { getRecentInterviewerTranscript: () => '', getContextSnapshot: () => '' },
        onChip: (c) => mark({ question: c.question, intent: c.intent, source: 'whisper', anchor: c.question, verdict: 'match' }, false),
    });

    for (const k of ev.classifies) statics.push({ at: k.at - DEFAULT_TURN_CONSTANTS.gateMs, order: 0, run: () => voice(false, k.at - DEFAULT_TURN_CONSTANTS.gateMs) });
    for (const v of ev.voice) statics.push({ at: v.at, order: 0, run: () => voice(v.on, v.at) });
    const voice = (on: boolean, at: number) => { if (spotter?.voice(on, at) === false) return; turn.speech(on, at); tick(); };
    for (const at of ev.interims ?? []) statics.push({ at, order: 1, run: () => spotter?.words(at) });
    ev.finals.forEach((f, i) => statics.push({ at: f.at, order: 1, run: () => {
        turn.final(f.text, f.at);
        sync();
        const id = turn.snapshot().id;
        if (id !== null) {
            const held = [...(finalsOf.get(id) ?? []), i];
            finalsOf.set(id, held);
            const texts = [...(spotTexts.get(id) ?? []), f.text];
            spotTexts.set(id, texts);
            textFinals.set(texts.join(' '), held);
            spotter?.final(id, f.text, f.at);
        }
        if (arm.rule === 'recomputed') detector.onTranscriptFinal({ speaker: 'interviewer', text: f.text, timestamp: f.at, final: true });
        tick();
    } }));
    if (arm.rule === 'recorded') {
        for (const m of ev.marks) statics.push({ at: m.at, order: 2, run: () => mark({ question: m.text, intent: 'verbal', source: m.source, anchor: m.text, verdict: 'match' }, true) });
    } else {
        for (const x of ev.raws ?? []) if (x.kind === 'mark' && x.source === 'live') statics.push({ at: x.at, order: 2, run: () => mark({ question: x.text, intent: 'verbal', source: 'live', anchor: x.anchor, verdict: 'match' }, true) });
    }
    for (const x of ev.raws ?? []) if (x.reason === 'stale-mark' && (arm.rule === 'recorded' || x.source === 'live')) statics.push({ at: x.at, order: 2, run: () => { if (staleDrop(turn, { source: x.source, question: x.text, anchor: x.anchor }, true, Date.now(), () => {}).tick) { sync(); tick(); } } });
    statics.sort((a, b) => a.at - b.at || a.order - b.order);

    vi.setSystemTime(statics[0].at - 1);
    if (arm.spotter) {
        const groq = arm.spotter.groq;
        spotter = createSpotter({
            now: Date.now,
            setTimer: (fn, ms) => setTimeout(fn, ms),
            clearTimer: (h) => clearTimeout(h as never),
            markSpotted: (id, at) => (dropped() ? 'gone' : turn.markSpotted(id, at)),
            onMarked: (id, _by, intent: SpotIntent | null) => {
                markedBy.set(id, markedBy.get(id) ?? 'groq');
                sync();
                turnDetection ??= { question: '', intent: intent ?? 'verbal', source: 'whisper', verdict: 'match', standIn: true };
                queueMicrotask(tick);
            },
            askGroq: (text) => {
                const finals = textFinals.get(text) ?? [];
                const now = turn.snapshot();
                out.asks.push({ at: Date.now(), finals, allowed: now.speaking || declined.has(now.id!) });   // design: the rule said no, or noise holds the voice
                const a = groq(finals, Date.now());
                return new Promise((resolve) => setTimeout(() => resolve(a.r), a.ms));
            },
            noEasyAnswer: () => {},
            reopen: () => {},
            assumeStop: (at) => { turn.speech(false, at); queueMicrotask(tick); },
            resume: (at) => { turn.speech(true, at); queueMicrotask(tick); },
            log: (line) => out.log.push(line),
        });
    }
    try {
        for (const e of statics) {
            await vi.advanceTimersByTimeAsync(Math.max(0, e.at - Date.now()));
            e.run();
            await vi.advanceTimersByTimeAsync(0);
        }
        await vi.advanceTimersByTimeAsync(60_000);
    } finally {
        spotter?.reset();
        detector.clear();
        vi.useRealTimers();
        quiet.forEach((q) => q.mockRestore());
    }
    return out;
}

const NO_GROQ = () => ({ r: null as DetectionResponse | null, ms: 0 });

/** The recording's Groq, turn by turn: its verdict on the text the turn has now, else on an earlier part of the turn; null after its first 429. */
function recordedGroq(ev: LogEvents, never: number[][]) {
    return (held: number[], now: number): { r: DetectionResponse | null; ms: number } => {
        if (ev.rateLimitedAt != null && now >= ev.rateLimitedAt) return { r: null, ms: 0 };
        const last = held[held.length - 1];
        const until = ev.finals[last + 1]?.at ?? Infinity;
        // A classify sent Groq the turn's own text, as askGroq does; a debounce call sent the last 30 s, so its "yes" may be about the
        // question before: main dropped such a chip as a stale mark, and it is no "yes" here.
        const stale = (g: { issuedAt: number; ms: number }) => ev.raws!.some((x) => x.reason === 'stale-mark' && x.source === 'whisper' && Math.abs(x.at - g.issuedAt - g.ms) <= 30);
        const within = (from: number) => {
            const inside = (at: number) => at >= from - 50 && at < until;
            const own = ev.classifies.filter((c) => c.verdict !== null && inside(c.at)).map((c) => ({ detected: c.verdict === 'question', confidence: 1, qLen: 1, ms: c.returnAt! - c.at }));
            return own.length ? own : (ev.groq ?? []).filter((g) => inside(g.issuedAt)).map((g) => ({ ...g, detected: g.detected && !stale(g) }));
        };
        const same = within(ev.finals[last].at);
        const answers = same.length ? same : within(ev.finals[held[0]].at);
        const g = answers[answers.length - 1];
        if (!g) { never.push(held); return { r: null, ms: 0 }; }
        const yes = g.detected && g.confidence >= 0.6 && g.qLen > 0;
        return { r: { detected: yes, confidence: g.confidence, question: yes ? held.map((i) => ev.finals[i].text).join(' ') : '', intent: 'verbal' } as DetectionResponse, ms: g.ms };
    };
}

/** A decision as one comparable line: time, kind, text, turn is by order. */
const line = (x: { at: number; d: TurnDecision }) => `${x.at} ${x.d.kind} ${'text' in x.d ? x.d.text : ''} ${'reason' in x.d ? x.d.reason : ''}`;
/** How many decisions of `a` and `b` have no identical twin. */
const differences = (a: string[], b: string[]) => {
    const left = new Map<string, number>();
    for (const x of a) left.set(x, (left.get(x) ?? 0) + 1);
    let extra = 0;
    for (const x of b) { const n = left.get(x) ?? 0; if (n) left.set(x, n - 1); else extra++; }
    return extra + [...left.values()].reduce((s, n) => s + n, 0);
};
const sentLines = (xs: { at: number; d: TurnDecision }[]) => xs.filter((x) => x.d.kind === 'dispatch' || x.d.kind === 'supersede').map(line);

/** Version 2 against the recording's Version 1, matched by the finals each dispatch holds. */
function compare(a: Sent[], b: Sent[]) {
    const shares = (x: Sent, y: Sent) => (x.finals.length && y.finals.length ? x.finals.some((i) => y.finals.includes(i)) : Math.abs(x.at - y.at) < 3000);
    const missing = a.filter((x) => !b.some((y) => shares(x, y)));
    const extra = b.filter((y) => !a.some((x) => shares(x, y)));
    // the delay of a dispatch's content: when Version 2 first sent the last final it holds
    const moved = a.flatMap((x) => { const y = b.find((z) => (x.finals.length ? z.finals.includes(x.finals[x.finals.length - 1]) : shares(x, z))); return y && Math.abs(y.at - x.at) > 50 ? [{ a: x, b: y, ms: y.at - x.at }] : []; });
    const count = (xs: Sent[], x: Sent) => xs.filter((y) => shares(x, y)).length;
    const more = a.filter((x) => count(b, x) > count(a, x)), fewer = a.filter((x) => count(b, x) > 0 && count(b, x) < count(a, x));
    return { missing, extra, moved, more, fewer };
}

// ---- the recorded flights ------------------------------------------------------------------------------------------------------

const RUNS = process.env.NATIVELY_RUNS_DIR ?? path.resolve(__dirname, '../test/golden/interview60.runs');
const FLIGHTS = ['2026-12-23T00-45-40-stress-38', '2026-12-23T01-42-02-stress-4l', '2026-12-24T03-16-21-n24a-vad', '2026-12-24T04-56-59-n24b-turn', '2026-12-24T13-11-37-n24c-all'];
const G1 = '2026-12-25T01-41-33-g1-v1';
const logOf = (run: string) => path.join(RUNS, run, 'natively_debug.log');
const here = (run: string): boolean => {
    const ok = fs.existsSync(logOf(run));
    if (!ok) process.stdout.write(`[replay] skipped ${run}: no natively_debug.log under NATIVELY_RUNS_DIR (${RUNS})\n`);
    return ok;
};
const read = (run: string) => parseRunLog(fs.readFileSync(logOf(run), 'utf8'));
const say = (s: string) => process.stdout.write(`[replay] ${s}\n`);
const APP = { revive: true, seal: true, rescue: true, textRule: true };

describe('run 2: Version 2 with 4 Live silent and Groq answering nothing', () => {
    for (const run of [...FLIGHTS, G1]) {
        it.skipIf(!here(run))(run, async () => {
            const ev = read(run);
            const old = replayLogEvents(ev, APP);
            const v1 = await play(ev, { rule: 'recorded', guards: false });
            const v2 = await play(ev, { rule: 'recorded', guards: false, spotter: { groq: NO_GROQ } });
            const turns = v2.log.flatMap((l): string[] => { const m = /groq asked turn=(\d+) /.exec(l); return m ? [m[1]] : []; });
            say(`run2 ${run}: decisions=${v1.decisions.length} dispatched=${sentLines(v1.decisions).length} v2-differs=${differences(v1.decisions.map(line), v2.decisions.map(line))} reader-differs(sent)=${differences(sentLines(old.decisions), sentLines(v1.decisions))} groq=${v2.asks.length} turns=${new Set(turns).size} unrecorded=${old.unrecorded}`);
            say(`reader ${run}: declined=${ev.declines!.length} late-report=${ev.lateReports!.length} classify=${ev.classifies.length} rule-verdicts=${ev.classifies.filter((c) => c.rule).length} groq-answers=${ev.groq!.length} interims=${ev.interims!.length}`);
            expect(ev.declines!.length).toBeGreaterThan(0);
            expect(v2.decisions.map(line)).toEqual(v1.decisions.map(line));
            expect(sentLines(v1.decisions)).toEqual(sentLines(old.decisions));
            expect(turns.length).toBe(v2.asks.length);
            expect(v2.asks.filter((a) => !a.allowed)).toEqual([]);
            expect(new Set(turns).size).toBe(turns.length);   // at most one request per turn
            // calibration: one mark that never arrives must show
            let n = 1, broke = 0;
            for (; n <= 40 && !broke; n++) broke = differences(v1.decisions.map(line), (await play(ev, { rule: 'recorded', guards: false, spotter: { groq: NO_GROQ }, dropMark: n })).decisions.map(line));
            say(`run2 ${run}: calibration, mark ${n - 1} dropped -> differs=${broke}`);
            expect(broke).toBeGreaterThan(0);
        }, 120_000);
    }
});

describe('run 3: g1, Version 2 with the text rule recomputed and Groq as recorded', () => {
    it.skipIf(!here(G1))('every turn dispatched in Version 1 is dispatched, or Groq was never asked about it', async () => {
        const ev = read(G1);
        const items = (JSON.parse(fs.readFileSync(path.join(RUNS, G1, 'interview60.timeline.json'), 'utf8')).items) as { id: string; playedAt: number }[];
        const item = (s: Sent) => [...items].reverse().find((i) => i.playedAt <= (ev.finals[s.finals[0]]?.at ?? s.at))?.id ?? '-';
        const never: number[][] = [];
        const v1 = await play(ev, { rule: 'recorded', guards: true });
        const v2 = await play(ev, { rule: 'recomputed', guards: true, spotter: { groq: recordedGroq(ev, never) } });
        const d = compare(v1.sent, v2.sent);
        const unasked = (s: Sent) => never.some((n) => n.some((i) => s.finals.includes(i)));
        const lostIn = (b: Sent[]) => compare(v1.sent, b).missing.filter((s) => !unasked(s));
        const lost = lostIn(v2.sent);
        const groqSaidNo = (s: Sent) => s.finals.length > 0 && ev.classifies.some((c) => c.verdict === 'not-a-question' && c.at >= ev.finals[s.finals[s.finals.length - 1]].at - 50 && c.at < (ev.finals[s.finals[s.finals.length - 1] + 1]?.at ?? Infinity));
        const show = (xs: Sent[], f: (s: Sent) => string = () => '') => xs.map((s) => `${item(s)}${f(s)}`).join(' ') || '-';
        const after429 = (s: Sent) => ((ev.rateLimitedAt ?? Infinity) <= s.at ? '/429' : '');
        say(`run3 (text rule recomputed): recorded-dispatches=${ev.recorded!.length} v1=${v1.sent.length} v2=${v2.sent.length} groq-asked=${v2.asks.length} never-asked=${never.length}`);
        say(`run3 missing(never asked)=${d.missing.length - lost.length}: ${show(d.missing.filter(unasked))}`);
        say(`run3 missing(other)=${lost.length}: ${show(lost, (s) => `/${s.by}${after429(s)}`)}`);
        say(`run3 extra=${d.extra.length}: ${show(d.extra, (s) => `/${s.by}${groqSaidNo(s) ? '/groq-no' : ''}${after429(s)}`)}`);
        const ruleOverGroq = v2.sent.filter((s) => s.by === 'rule' && groqSaidNo(s));
        say(`run3 marked by the rule where recorded Groq said no=${ruleOverGroq.length}: ${show(ruleOverGroq)}`);
        say(`run3 more-dispatches=${d.more.length}: ${show(d.more)} | fewer=${d.fewer.length}: ${show(d.fewer)}`);
        say(`run3 later=${d.moved.filter((m) => m.ms > 0).length}: ${d.moved.filter((m) => m.ms > 0).map((m) => `${item(m.a)}+${m.ms}ms/${m.b.by}`).join(' ') || '-'}`);
        say(`run3 earlier=${d.moved.filter((m) => m.ms < 0).length}: ${d.moved.filter((m) => m.ms < 0).map((m) => `${item(m.a)}${m.ms}ms/${m.b.by}`).join(' ') || '-'}`);
        expect(lost).toEqual([]);
        expect(v2.asks.filter((a) => !a.allowed).length).toBe(0);
        // calibration: one mark that never arrives must cost a turn
        let n = 1, broke = 0;
        for (; n <= 60 && !broke; n++) broke = lostIn((await play(ev, { rule: 'recomputed', guards: true, spotter: { groq: recordedGroq(ev, []) }, dropMark: n })).sent).length;
        say(`run3 calibration: mark ${n - 1} dropped -> lost=${broke}`);
        expect(broke).toBeGreaterThan(0);
    }, 300_000);
});
