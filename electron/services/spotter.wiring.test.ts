import { describe, it, expect, vi, beforeAll, beforeEach, afterAll, afterEach } from 'vitest';
import { createInterviewerTurn, readsFinished, type TurnDecision } from './interviewerTurn';
import { ChipDeduper } from './ChipDeduper';
import { reconcileLiveQuestion, reconcileWindowMs, type RecentSpeech, type ReconcileVerdict } from './questionReconcile';
import { QuestionDetector } from './QuestionDetector';
import { createSpotter, type Spotter, type SpotIntent } from './spotter';
import { pickTurnDetection, turnDispatchInput } from './turnDispatch';
import { followerDispatch, followerAsksNothing } from './follower';
import { answerStart, commitAnswer, commitSupersede, type CommitDeps, type CommitDetection } from './turnFeed';
import { createAnswerQueue } from './answerQueue';
import { SttBackup, type BackupSegment, type Takeover } from '../audio/sttBackup';
import { DeepgramStreamingSTT } from '../audio/DeepgramStreamingSTT';
import { EventEmitter } from 'node:events';
import { applyLiveQuestion, type AnswerMessage } from '../../src/lib/answerMessages';
import type { DetectionResponse } from '../llm/prompts/questionDetection';

/**
 * Version 2: the real turn machine, ChipDeduper, reconcileLiveQuestion, QuestionDetector and spotter, chained in main.ts's order
 * (main.ts itself cannot be imported; main.v2Wiring.test.ts pins its hooks on the source). Fake clock, fake Groq, no network.
 */
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

type Intent = 'verbal' | 'coding' | 'behavioral';
interface Input extends CommitDetection { question: string; intent: Intent; source: 'live' | 'whisper'; anchor?: string; verdict: ReconcileVerdict; turnDispatch?: true; standIn?: true; liveText?: string; follower?: true; replacesTurn?: number }

type Stt = EventEmitter & { notifyVoice?: (speaking: boolean) => void };
function app(o: { queue?: boolean; backup?: boolean; stt?: Stt; muteResume?: boolean } = {}) {
    const logs: string[] = [];
    const log = (l: string) => { logs.push(l); };
    const turn = createInterviewerTurn(undefined, readsFinished, { revive: true, seal: true, rescue: true, split: () => spotter !== null });
    let sentType: { turn: number; intent: Intent } | null = null;
    let answeredTurn: number | null = null;
    const noEasy: number[] = [];
    const deduper = new ChipDeduper();
    const recent: RecentSpeech[] = [];
    const asked: { text: string; answer(r: DetectionResponse | null): Promise<void> }[] = [];
    const committed: { question: string; intent: string; source: string; replace: boolean; joinsTurn?: number; turnId?: number }[] = [];
    const running: number[] = [];
    let rows: AnswerMessage[] = [];
    let rowId = 0;
    let detectorGroq = true;
    let spotter: Spotter | null = null;
    let version: 1 | 2 = 1;
    let turnSeenId: number | null = null;
    let turnDetection: Input | null = null;
    let turnDedupId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let calls = 0;
    const finalizes: number[] = [];   // main's notifyVoice(false) for an assumed stop
    const dispatchedAt: number[] = [];
    const queue = o.queue ? createAnswerQueue({ now: Date.now, setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as never), log, stallMs: 0, startStallMs: 0, onNoFirstToken: () => {}, typedHoldMaxMs: 60_000 }) : null;

    const newSpotter = () => createSpotter({
        now: Date.now,
        setTimer: (fn, ms) => setTimeout(fn, ms),
        clearTimer: (h) => clearTimeout(h as never),
        markSpotted: (id, at) => turn.markSpotted(id, at),
        onMarked: (_id, _by, intent: SpotIntent | null) => {
            sync();
            turnDetection ??= { question: '', intent: intent ?? 'verbal', source: 'whisper', verdict: 'match', standIn: true };
            queueMicrotask(tick);
        },
        askGroq: (text) => new Promise((resolve) => { asked.push({ text, answer: async (r) => { resolve(r); await vi.advanceTimersByTimeAsync(0); } }); }),
        noEasyAnswer: (id) => { noEasy.push(id); },
        reopen: () => {},
        assumeStop: (at: number) => { finalizes.push(Date.now()); stt.notifyVoice?.(false); backup?.voice(false, at); turn.speech(false, at); queueMicrotask(tick); },
        resume: (at: number) => { stt.notifyVoice?.(true); backup?.voice(true, at); turn.speech(true, at); queueMicrotask(tick); },
        log,
    });
    /** main's applyPipeline: a session event follows the switch (the refresh), modelled as arriving at once. */
    const apply = (atTurnChange = false) => {
        const want = version === 2;
        if (want === (spotter !== null)) return;
        const s = turn.snapshot();
        if (!atTurnChange && s.open && !s.dispatched) return;
        if (want) { spotter = newSpotter(); detectorGroq = false; spotter.session({ gen: 1, at: Date.now(), why: 'up' }); }
        else { spotter!.reset(); spotter = null; detectorGroq = true; }
    };
    const turnIs = (prev: number | null, next: number | null) => { apply(true); spotter?.turnIs(prev, next, Date.now()); };
    function sync() {
        const id = turn.snapshot().id;
        if (id === turnSeenId) return;
        const prev = turnSeenId;
        turnSeenId = id; turnDetection = null; turnDedupId = undefined;
        turnIs(prev, id);
    }
    const deps = (): CommitDeps => ({
        broadcast: (_c, p) => {
            committed.push({ ...p });
            rows = applyLiveQuestion(rows, p.question, p.replace, () => `q${++rowId}`, p.joinsTurn);
        },
        turnAnswered: (id, at) => turn.answered(id, at),
        noteAnswered: () => {},
        routerAnswered: () => {},
        outcomeDispatched: () => {},
        answerDetection: async (d, opts) => {
            dispatchedAt.push(Date.now());
            if (d.turnId == null) return;
            running.push(d.turnId);
            turn.answerShown(d.turnId);
            if (!opts.replace) rows = [...rows, { id: `a${++rowId}`, role: 'system', intent: 'what_to_answer', text: `answer ${d.turnId}`, turnId: d.turnId }];
        },
        now: Date.now,
        logError: log,
    });
    function dispatch(d: Input) {
        if (!d.turnDispatch) {   // the mark block (Auto)
            const now = Date.now();
            if (deduper.answeredDuplicate({ question: d.question, source: d.source, anchor: d.anchor })) return;
            if (turn.lateReport(now)) return;
            if (d.source === 'live' && spotter?.report31(d.verdict, now) === 'ignore') return;
            if (d.source === 'live') turn.liveClaim(d.liveText ?? d.question, now);
            turn.detected(d.source, now, undefined, undefined, undefined, undefined, d.source === 'live' ? (d.liveText ?? d.question) : d.question);
            sync();
            const verified = d.verdict === 'match' || d.verdict === 'paraphrase';
            turnDetection = turnDetection?.standIn && verified ? d : pickTurnDetection(turnDetection, d);
            spotter?.marked(turnSeenId!, d.source === 'live' ? '3.1' : 'rule', now);
            tick();
            return;
        }
        const c = { question: d.question, source: d.source, anchor: d.anchor };
        const v = d.follower ? deduper.admitFollower(c) : deduper.admit(c);
        if (!v.admitted) return;
        turnDedupId = v.id; deduper.markAnswered(v.id);
        if (d.turnDispatch && d.turnId != null) answeredTurn = d.turnId;
        if (d.turnId != null) { turn.answerDue(d.turnId, Date.now()); spotter?.answered(d.turnId, Date.now()); }
        const dedupId = v.id!, id = d.turnId;
        commitAnswer(queue, id, answerStart(deps(), d, dedupId, 'fresh'), () => { deduper.unmarkAnswered(dedupId); if (id != null) { turn.answerFailed(id, Date.now()); spotter?.answerFailed(id, Date.now()); } }, d.replacesTurn);
    }
    const spotDispatched = (input: Input) => {
        if (input.turnId == null) return;
        const joins = spotter?.joinsTurn(input.turnId);
        if (joins !== undefined) input.joinsTurn = joins;
        spotter?.dispatched(input.turnId, Date.now());
    };
    const detector = new QuestionDetector({
        client: { detect: async () => null },   // NO_GROQ: the text rule
        snapshotProvider: { getRecentInterviewerTranscript: () => recent.map((r) => r.text).join(' '), getContextSnapshot: () => '' },
        onChip: (c) => dispatch({ question: c.question, intent: c.intent, source: 'whisper', anchor: c.question, verdict: 'match' }),
    });
    function act(d: TurnDecision) {
        if (d.kind === 'classify') {
            void detector.detectNow(d.text).then((verdict) => {
                const out = turn.detected('whisper', Date.now(), verdict, d.turn, d.finals, d.live);
                if (out && out.outcome === 'declined') { log(`declined turn=${out.turn}`); spotter?.ruleNo(out.turn, Date.now()); }
                if (out && out.outcome === 'revived') spotter?.marked(out.turn, 'rule', Date.now());
                tick();
            });
        } else if (d.kind === 'dispatch' || d.kind === 'supersede') {
            const base: Input = turnDetection ?? { question: d.text, intent: 'verbal', source: 'whisper', anchor: d.text, verdict: 'match' };
            const input = turnDispatchInput(base, d, turn.snapshot().id) as Input;
            if (d.kind === 'dispatch' && d.follows && followerDispatch(d.follows, input, { turn, spotter, queue, leaderIntent: sentType?.turn === d.follows.turn ? sentType.intent : undefined, detected: turnDetection?.intent, now: Date.now(), log }) === 'skip') return;
            if (input.turnId != null) sentType = { turn: input.turnId, intent: input.intent };
            if (d.kind === 'dispatch' && d.follows && followerAsksNothing(d.follows.own) && answeredTurn !== d.follows.turn) delete input.follower;
            spotDispatched(input);
            if (d.kind === 'dispatch' || turnDedupId === undefined) { dispatch(input); return; }
            deduper.extend(turnDedupId, d.text);
            if (input.turnId != null) { turn.answerDue(input.turnId, Date.now()); spotter?.answered(input.turnId, Date.now()); }
            commitSupersede(queue, input.turnId, { inPlace: answerStart(deps(), input, turnDedupId, 'inPlace'), fresh: answerStart(deps(), input, turnDedupId, 'fresh') });
        } else if (d.kind === 'close') {
            turnDetection = null; turnDedupId = undefined;
            const prev = turnSeenId; turnSeenId = null;
            turnIs(prev, null);
        }
    }
    function tick() {
        if (timer) { clearTimeout(timer); timer = null; }
        sync();
        for (let i = 0; i < 8; i++) {
            const d = turn.tick(Date.now());
            if (d.kind === 'idle' || d.kind === 'hold') break;
            act(d);
        }
        const next = turn.nextTimerAt(Date.now());
        if (next !== null) timer = setTimeout(tick, Math.max(0, next - Date.now()));
    }

    const wait = async (ms: number) => { await vi.advanceTimersByTimeAsync(ms); };
    const voice = async (active: boolean) => { const at = Date.now(); stt.notifyVoice?.(active); backup?.voice(active, at); if (spotter?.voice(active, at) !== false) { turn.speech(active, at); tick(); } await wait(0); };
    /** main's transcript path: an interim, and a final with no voice transition of its own (noise holds the detector at "speaking"). */
    const heard = (text: string, at: number) => {
        if (!spotter) return;
        sync();
        const id = turn.snapshot().id;
        if (id === null) return;
        spotter.final(id, text, at);
        if (turn.snapshot().follows) spotter.marked(id, 'follow', at);
    };
    const interim = async () => { turn.interim(); spotter?.words(Date.now()); await wait(0); };
    /** main's onTranscript: one handler for Deepgram's finals and the backup's. */
    const enter = (text: string, continues?: boolean) => {
        const at = Date.now();
        recent.push({ text, at, final: true });
        turn.final(text, at, undefined, continues);
        heard(text, at);
        detector.onTranscriptFinal({ speaker: 'interviewer', text, timestamp: at, final: true });
        tick();
    };
    /** A final of Deepgram: the class's own events, then main's gate (createSTTProvider). */
    const deepgram = (text: string) => {
        stt.emit('alive', { at: Date.now(), final: true });
        stt.emit('transcript', { text, isFinal: true });
        if (backup?.final({ text, isFinal: true, confidence: 1 })) return;
        enter(text);
    };
    const final = async (text: string) => { deepgram(text); await wait(0); };
    // The Deepgram backup as main wires it, on a stand-in for the class that emits its health events.
    const stt: Stt = o.stt ?? new EventEmitter();
    const takeovers: Takeover[] = [];
    const statuses: unknown[] = [];
    const backup = o.backup ? new SttBackup({
        now: Date.now,
        setTimer: (fn, ms) => { const h = setTimeout(fn, ms); return () => clearTimeout(h); },
        deliver: (seg: BackupSegment) => enter(seg.text, seg.continues),
        onTakeover: (t) => takeovers.push(t),
        onStatus: (st) => statuses.push(st),
        ...(o.muteResume === false ? {} : { onMute: () => spotter?.sttMuted() }),
    }) : null;
    if (backup) { backup.attach(stt); backup.expect(true); backup.liveUp(true); if (!o.stt) stt.emit('socket', { open: true }); }
    // The real class (o.stt): its transcripts go the way main's handler sends them.
    o.stt?.on('transcript', (s: { text: string; isFinal: boolean }) => {
        if (!s.isFinal) { turn.interim(); spotter?.words(Date.now()); tick(); return; }
        if (backup?.final({ text: s.text, isFinal: true, confidence: 1 })) return;
        enter(s.text);
    });
    /** 4 Live's raw words ('heard'): the session emits them before the call of the same message. */
    const live4 = async (text: string) => { backup?.heard(text); await wait(0); };
    /** The class's events for a socket that failed, and for one unanswered voice stop. */
    const socketDown = () => { stt.emit('lost'); stt.emit('socket', { open: false }); stt.emit('reconnecting'); };
    const unanswered = async () => { stt.emit('unanswered', { at: Date.now() }); await wait(0); };
    const candidate = async () => { turn.candidateSpoke(Date.now()); tick(); await wait(0); };
    /** A stretch of voice with interim words, then the stop and the final. */
    const say = async (text: string, ms = 1500) => {
        await voice(true);
        await wait(ms);
        turn.interim(); spotter?.words(Date.now());
        await voice(false);
        deepgram(text);
        await wait(0);
    };
    /** main's answer failure: the engine's end handler. */
    const fail = async (id: number) => { turn.answerFailed(id, Date.now()); spotter?.answerFailed(id, Date.now()); queue?.ended(id, 'failed'); await wait(0); };
    const call4 = async (kind: 'question' | 'no', type?: 'behavioral' | 'verbal_technical' | 'coding_heavy') => {
        spotter?.spot({ gen: 1, id: `c${++calls}`, kind, at: Date.now(), ...(type ? { type } : {}) });
        await wait(0);
    };
    const report31 = async (question: string, intent: Intent = 'verbal') => {
        const r = reconcileLiveQuestion(question, recent.filter((s) => s.at >= Date.now() - reconcileWindowMs(question)));
        dispatch({ question: r.text, intent: r.verdict === 'replaced' ? 'verbal' : intent, source: 'live', anchor: r.anchor ?? undefined, verdict: r.verdict, liveText: question });
        await wait(0);
    };
    const setVersion = (v: 1 | 2) => { version = v; apply(); };
    return {
        live4, socketDown, unanswered, takeovers, statuses, say, voice, interim, fail, noEasy, final, candidate, finalizes, dispatchedAt, wait, call4, report31, setVersion, committed, asked, logs, running, queue,
        rows: () => rows,
        texts: () => committed.map((c) => c.question),
        groq: () => detectorGroq,
        hasSpotter: () => spotter !== null,
        lines: (p: string) => logs.filter((l) => l.startsWith(p)),
    };
}

/** The text rule rejects it: no "?", no question word first. */
const TOPIC = 'Right, now your own thoughts on regularisation, please.';   // over six words: reads finished, no unfinished hold
const groqYes: DetectionResponse = { detected: true, question: 'thoughts on regularisation', intent: 'coding', confidence: 0.9 };

describe('Version 2 in main order', () => {
    it('a one-topic question only Groq finds is answered once', async () => {
        const a = app(); a.setVersion(2);
        await a.say(TOPIC);
        await a.wait(2500);
        expect(a.lines('declined')).toHaveLength(1);
        expect(a.asked).toHaveLength(1);
        expect(a.committed).toHaveLength(0);
        await a.asked[0].answer(groqYes);
        expect(a.texts()).toEqual([TOPIC]);   // ticked at once: a parked turn's own next timer is the 8 s fail-safe
        await a.wait(15_000);
        expect(a.texts()).toEqual([TOPIC]);
        expect(a.committed[0].intent).toBe('coding');   // Groq alone marked: its type
        expect(a.asked).toHaveLength(1);
    });

    it("4 Live's question, then 3.1's report of it: one answer", async () => {
        const a = app(); a.setVersion(2);
        await a.say(TOPIC);
        await a.wait(1200);
        await a.call4('question', 'behavioral');
        await a.wait(300);
        await a.report31('What are your thoughts on regularisation?');
        await a.wait(15_000);
        expect(a.texts()).toEqual([TOPIC]);
        expect(a.asked).toHaveLength(0);
    });

    it('a stand-in from 4 Live gives way to a verified 3.1 mark that comes before the dispatch', async () => {
        const a = app(); a.setVersion(2);
        await a.say('Right, your thoughts on regularisation and');   // unfinished: the dispatch waits
        await a.wait(900);
        await a.call4('question', 'behavioral');
        expect(a.committed).toHaveLength(0);
        await a.report31('What are your thoughts on regularisation?');
        await a.wait(15_000);
        expect(a.committed).toHaveLength(1);
        expect(a.committed[0].intent).toBe('verbal');   // 3.1's verified type, not the stand-in's
    });

    it('a report the words do not support, after a valid "no", passes and is logged would-ignore', async () => {
        const a = app(); a.setVersion(2);
        await a.say('So that is how the team is organised.');
        await a.wait(1200);
        await a.call4('no');
        await a.wait(1500);
        expect(a.asked).toHaveLength(0);
        await a.report31('How would you shard a busy database?');
        await a.wait(15_000);
        expect(a.lines('[Spot] report31')).toEqual(['[Spot] report31 would-ignore turn=1 why=valid-no']);
        expect(a.committed).toHaveLength(1);
    });

    it('a follow-up on an open answered turn: 4 Live keeps its call, the turn is corrected, Groq is not asked', async () => {
        const a = app(); a.setVersion(2);
        await a.say('Explain how a hash map handles collisions.');
        await a.wait(4000);
        expect(a.committed).toHaveLength(1);
        await a.say('Your thoughts on resizing too.');
        await a.wait(1000);
        await a.call4('question');
        await a.wait(15_000);
        expect(a.lines('[Spot] call=question').some((l) => l.includes('turn=2 ') && l.includes('used=yes why=already'))).toBe(true);
        expect(a.committed.map((c) => c.replace)).toEqual([false, false]);
        expect(a.asked).toHaveLength(0);
    });

    it('1 to 2 to 1 with Groq in flight: the answer that comes late marks nothing', async () => {
        const a = app();
        await a.say('Explain what a bloom filter is.');
        await a.wait(12_000);
        expect(a.committed).toHaveLength(1);
        a.setVersion(2);
        expect(a.groq()).toBe(false);
        await a.say(TOPIC);
        await a.wait(2500);
        expect(a.asked).toHaveLength(1);
        a.setVersion(1);
        expect(a.hasSpotter()).toBe(true);        // the turn is open and not dispatched: at the next turn
        await a.wait(15_000);                     // the declined turn closes
        expect(a.hasSpotter()).toBe(false);
        expect(a.groq()).toBe(true);
        await a.asked[0].answer(groqYes);
        await a.wait(15_000);
        expect(a.committed).toHaveLength(1);
        expect(a.lines('[Spot] groq asked')).toHaveLength(0);   // reset() dropped the answer on its way
        await a.say('Explain how consistent hashing works.');
        await a.wait(12_000);
        expect(a.committed).toHaveLength(2);
    });

    it('a correction of a joined second question, on screen: every row is kept', async () => {
        const a = app(); a.setVersion(2);
        await a.say('What is a race condition in threaded code?');
        await a.wait(1500);
        await a.say('Explain how you would prevent one.');
        await a.wait(4000);
        expect(a.committed[1].joinsTurn).toBe(1);
        await a.say('Using only a mutex.');
        await a.wait(15_000);
        expect(a.committed[2]).toMatchObject({ replace: false, joinsTurn: 2 });
        const questions = a.rows().filter((r) => r.role === 'user');
        expect(questions.map((r) => [r.text.slice(2).trim(), r.joined === true])).toEqual([
            ['What is a race condition in threaded code?', false],
            ['Explain how you would prevent one.', true],
            ['Explain how you would prevent one. Using only a mutex.', true],
        ]);
    });

    it('a correction of a queued second question (not itself a follower): both are answered', async () => {
        const a = app({ queue: true }); a.setVersion(2);
        await a.say('What is a race condition in threaded code?');   // its answer never ends below: turn 2 waits
        await a.wait(1500);
        await a.say('Explain how you would prevent one.');
        await a.wait(4000);
        await a.say('Using only a mutex.');
        await a.wait(3000);
        expect(a.committed).toHaveLength(1);
        a.queue!.ended(1, 'completed');
        await a.wait(0);
        a.queue!.ended(2, 'completed');
        await a.wait(0);
        expect(a.texts().slice(1)).toEqual(['Explain how you would prevent one.', 'Explain how you would prevent one. Using only a mutex.']);
        expect(a.committed[1].joinsTurn).toBe(1);
    });

    it('Version 1: no spotter, no joinsTurn key, no Spot line', async () => {
        const a = app();
        await a.say('What is a race condition in threaded code?');
        await a.wait(1500);
        await a.say('Explain how you would prevent one.');
        await a.wait(15_000);
        expect(a.committed).toHaveLength(2);
        expect(a.committed.every((c) => !('joinsTurn' in c))).toBe(true);
        expect(a.lines('[Spot]')).toHaveLength(0);
    });
});

/** T11, smoke v2s item C01: steady noise holds our detector at "speaking"; 4 Live's question call is then the end of speech. */
describe('Version 2 in noise: an assumed stop', () => {
    const ASK = 'What is an ROC curve?';
    const noisy = () => { const a = app(); a.setVersion(2); return a; };
    /** C01: speech ends at 0 (48.38 in the log), the call 1.36 s later; returns the zero. Deepgram answers the Finalize 0.17 s after it. */
    const c01 = async (a: ReturnType<typeof app>, text = ASK) => {
        await a.voice(true);            // noise, long before the question
        await a.wait(8000);
        await a.interim();
        await a.wait(400);
        const end = Date.now();
        await a.wait(1360);
        await a.call4('question', 'verbal_technical');
        await a.wait(170);
        await a.final(text);
        return end;
    };

    it('C01: one Finalize at the call, the answer within 0.5 s of its final', async () => {
        const a = noisy();
        const end = await c01(a);
        await a.wait(500);
        expect(a.finalizes).toEqual([end + 1360]);
        expect(a.texts()).toEqual([ASK]);
        expect(a.dispatchedAt[0] - (end + 1530)).toBeGreaterThanOrEqual(200);
        expect(a.lines('[Spot] assumed-stop')).toEqual(['[Spot] assumed-stop turn=1 id=1:c1']);
    });

    it("the detector's own stop, later, changes nothing", async () => {
        const a = noisy();
        await c01(a);
        await a.wait(1400);
        await a.voice(false);           // 52.28 in the log
        await a.wait(20_000);
        expect(a.texts()).toEqual([ASK]);
        expect(a.committed[0].replace).toBe(false);
        expect(a.finalizes).toHaveLength(1);
    });

    it("the detector's stop between the call and the final does not move the gate", async () => {
        const a = noisy();
        await a.voice(true); await a.wait(8000); await a.interim();
        await a.wait(1760);
        await a.call4('question');
        const called = Date.now();
        await a.wait(100); await a.voice(false); await a.voice(true);
        await a.wait(70); await a.final(ASK);
        await a.wait(500);
        expect(a.texts()).toEqual([ASK]);
        expect(a.dispatchedAt[0] - called).toBeLessThanOrEqual(670);
    });

    it('noise for 20 s, with blips: one answer, and the next question in noise is its own', async () => {
        const a = noisy();
        await c01(a);
        for (let i = 0; i < 5; i++) { await a.wait(3000); await a.voice(false); await a.wait(1000); await a.voice(true); }
        expect(a.texts()).toEqual([ASK]);
        expect(a.committed[0].replace).toBe(false);
        await c01(a, 'How does a random forest work?');
        await a.wait(15_000);
        expect(a.texts()).toEqual([ASK, 'How does a random forest work?']);
        expect(a.committed[1].replace).toBe(false);
    });

    it('a lead-in ("no") then the question in noise: one answer, after the question', async () => {
        const a = noisy();
        await a.voice(true); await a.wait(8000);
        await a.interim();
        await a.final('Right, a new topic now.');
        await a.wait(900);
        await a.call4('no');
        expect(a.finalizes).toHaveLength(0);
        await a.wait(1500);
        await a.interim();
        await a.wait(1400);
        await a.call4('question');
        await a.wait(170);
        await a.final(ASK);
        await a.wait(15_000);
        expect(a.committed).toHaveLength(1);
        expect(a.texts()[0]).toContain(ASK);
        expect(a.finalizes).toHaveLength(1);
    });

    it('a two-part question in noise: the second part is a continuation', async () => {
        const a = noisy();
        await c01(a, 'Explain to me what an ROC curve is.');
        await a.wait(1500);
        expect(a.committed).toHaveLength(1);
        await a.interim();              // real new words: the voice is on again
        await a.wait(1200);
        await a.final('And how do you read it?');
        await a.wait(1000);
        expect(a.committed).toHaveLength(1);   // still speaking: waits, as today
        await a.call4('question');
        await a.wait(600);
        expect(a.committed.map((c) => c.replace)).toEqual([false, false]);
        expect(a.finalizes).toHaveLength(2);
        await a.wait(1000); await a.voice(false);
        await a.wait(15_000);
        expect(a.committed).toHaveLength(2);
    });

    it('new words before the dispatch hold it: the two parts go out as one', async () => {
        const a = noisy();
        await c01(a, 'Explain the ROC curve to me and');
        await a.wait(800);
        await a.interim();
        await a.wait(1500);
        expect(a.committed).toHaveLength(0);
        await a.final('how do you read it?');
        await a.call4('question');
        await a.wait(15_000);
        expect(a.texts()).toEqual(['Explain the ROC curve to me and how do you read it?']);
    });

    it('a call with no words at all: nothing is dispatched, the turn times out as today', async () => {
        const a = noisy();
        await a.voice(true); await a.wait(9000);
        await a.call4('question');
        await a.wait(20_000);
        expect(a.committed).toHaveLength(0);
        expect(a.asked).toHaveLength(0);
        await c01(a);
        await a.wait(15_000);
        expect(a.texts()).toEqual([ASK]);
    });

    it('a call with no turn open marks the turn that opens within 3 s', async () => {
        const a = noisy();
        await a.voice(true); await a.wait(8000);
        await a.interim(); await a.candidate();   // the turn closes, the noise goes on
        await a.wait(1000);
        await a.call4('question');
        await a.wait(170);
        await a.final(TOPIC);   // the text rule says no
                await a.wait(500);
        expect(a.texts()).toEqual([TOPIC]);
    });

    it('... and not one that opens later than that', async () => {
        const a = noisy();
        await a.voice(true); await a.wait(8000);
        await a.interim(); await a.candidate();
        await a.wait(1000);
        await a.call4('question');
        await a.wait(3500);
        await a.final('So that is how the team is organised.');
        await a.wait(20_000);
        expect(a.committed).toHaveLength(0);
    });

    it('a call while the answered turn is still open: no second answer, no correction', async () => {
        const a = noisy();
        await c01(a);
        await a.wait(2000);
        await a.voice(false); await a.wait(400); await a.voice(true);
        await a.wait(3000);
        await a.call4('question');
        await a.wait(20_000);
        expect(a.texts()).toEqual([ASK]);
    });

    it('the detector stopped just now (not noise): no assumed stop, though it speaks again', async () => {
        const a = noisy();
        await a.voice(true); await a.wait(1500); await a.interim(); await a.voice(false);
        await a.wait(900);
        await a.voice(true); await a.interim();
        await a.wait(300);
        await a.call4('question');
        expect(a.finalizes).toHaveLength(0);
        expect(a.lines('[Spot] assumed-stop')).toHaveLength(0);
    });

    it('a "no" call assumes nothing', async () => {
        const a = noisy();
        await a.voice(true); await a.wait(8000); await a.interim();
        await a.call4('no');
        expect(a.finalizes).toHaveLength(0);
    });
});

describe('T11 review F2: the words 4 Live heard go out with the lead-in', () => {
    it('a Finalize answered after 300 ms: one answer holding both, no correction', async () => {
        const a = app(); a.setVersion(2);
        await a.voice(true); await a.wait(8000);
        await a.interim();
        await a.final('So that is how the team is organised.');
        await a.wait(1500);
        await a.interim();
        await a.wait(1400);
        await a.call4('question');
        await a.wait(300);
        await a.final('What is an ROC curve?');
        await a.wait(15_000);
        expect(a.committed).toHaveLength(1);
        expect(a.texts()[0]).toContain('ROC curve');
    });
});

/** DESIGN-s2 section A + the T12 rulings, in main's order. Invented text only. */
describe('Version 2 never replaces an answer (follower turns)', () => {
    const T1 = 'Explain how a hash map handles collisions.';
    const two = async (o: { queue?: boolean } = {}) => {
        const a = app(o); a.setVersion(2);
        await a.say(T1);
        await a.wait(4000);
        return a;
    };
    const then = async (a: ReturnType<typeof app>, text: string, ms = 4000) => { await a.say(text); await a.wait(ms); };
    const follows = (a: ReturnType<typeof app>) => a.lines('[Spot] follow ');

    it('a constraint is a new answer under the first, with its own turn id and one log line', async () => {
        const a = await two();
        await then(a, 'Assume ten million users.');
        expect(a.texts()).toEqual([T1, `${T1} Assume ten million users.`]);
        expect(a.committed.map((c) => c.replace)).toEqual([false, false]);
        expect(a.rows().filter((r) => r.role === 'system').map((r) => r.turnId)).toEqual([1, 2]);
        expect(follows(a)).toEqual(['[Spot] follow turn=2 of=1 text=joined why=sent']);
    });

    for (const [own, why, text] of [['Take your time.', 'follow-empty', 'joined'], ['Explain how a hash map handles collisions.', 'follow-repeat', 'joined']]) {
        it(`${why}: nothing is sent, and the next part joins the first`, async () => {
            const a = await two();
            await then(a, own);
            expect(a.texts()).toEqual([T1]);
            expect(follows(a)).toEqual([`[Spot] follow turn=2 of=1 text=${text} why=${why}`]);
            await then(a, 'Using open addressing.');
            expect(a.texts()).toEqual([T1, `${T1} Using open addressing.`]);
            expect(a.committed[1].joinsTurn).toBe(1);   // the silent turn is skipped
        });
    }

    it('the ear\'s late report of the first question after an empty follower is still a late report', async () => {
        const a = await two();
        await then(a, 'Okay.', 12_000);
        await a.report31('How are hash map collisions handled then?');
        await a.wait(15_000);
        expect(a.committed).toHaveLength(1);
    });

    it('a repeat that ends in "?" goes out after the first answer failed', async () => {
        const a = app(); a.setVersion(2);
        const q = 'How does a hash map handle collisions';
        await a.say(q);
        await a.call4('question');   // the text rule needs no help, the dispatch waits out the unfinished hold
        await a.wait(6000);
        await a.fail(1);
        await then(a, `${q}?`);
        expect(a.texts()).toEqual([q, `${q}?`]);
    });

    it('a follower takes the first turn\'s type, and a coding request its own', async () => {
        const a = app(); a.setVersion(2);
        await a.say('Tell me about a time you disagreed with your lead.');
        await a.wait(900);
        await a.call4('question', 'behavioral');
        await a.wait(4000);
        const first = a.committed[0].intent;
        await then(a, 'Focus on what you learned.');
        await then(a, 'Write a function that sorts those notes.');
        expect(a.committed.map((c) => c.intent)).toEqual([first, first, 'coding']);
    });

    it('a behavioral first turn (4 Live\'s stand-in) keeps it on the follower', async () => {
        const a = app(); a.setVersion(2);
        await a.say(TOPIC);
        await a.wait(1200);
        await a.call4('question', 'behavioral');
        await a.wait(2000);
        await then(a, 'Focus on the testing side.');
        expect(a.committed.map((c) => c.intent)).toEqual(['behavioral', 'behavioral']);
    });

    it('4 Live\'s "no" on a follower reaches the arbiter, once, and Groq is not asked', async () => {
        const a = await two();
        await a.say('Assume ten million users.');
        await a.wait(700);
        await a.call4('no');
        await a.wait(5000);
        expect(a.noEasy).toEqual([2]);
        expect(a.asked).toHaveLength(0);
        expect(a.lines('[Spot] disagree')).toHaveLength(0);
    });

    it('three statements behind a running answer: the queued follower is replaced by the longer one', async () => {
        const a = await two({ queue: true });
        await then(a, 'In production.', 3000);
        await then(a, 'On a budget.', 3000);
        await then(a, 'With two replicas.', 3000);
        expect(a.queue!.snapshot().queued).toHaveLength(1);
        a.queue!.ended(1, 'completed');
        await a.wait(0);
        expect(a.texts()).toEqual([T1, `${T1} In production. On a budget. With two replicas.`]);
        expect(a.committed[1].joinsTurn).toBe(1);
        a.queue!.ended(a.queue!.snapshot().inFlight!, 'completed');
        await a.wait(0);
        expect(a.queue!.snapshot()).toMatchObject({ inFlight: null, queued: [] });
        expect(follows(a).map((l) => l.split('why=')[1])).toEqual(['sent', 'merged', 'merged']);
    });

    it('a follower already started is never replaced; a question of its own never takes a queued one\'s place', async () => {
        const a = await two({ queue: true });
        await then(a, 'In production.', 3000);
        a.queue!.ended(1, 'completed');        // the follower starts
        await a.wait(0);
        await then(a, 'On a budget.', 3000);
        await then(a, 'What would the load factor be?', 3000);
        expect(a.queue!.snapshot().queued).toHaveLength(2);
    });

    it('the first answer fails while the follower waits: the follower still goes out', async () => {
        const a = await two({ queue: true });
        await then(a, 'In production.', 3000);
        await a.fail(1);
        expect(a.texts()).toEqual([T1, `${T1} In production.`]);
    });

    it('2 to 1 with a follower open: it is answered the Version 2 way, and the next one replaces again', async () => {
        const a = await two();
        await a.say('Assume ten million users.');
        a.setVersion(1);
        await a.wait(4000);
        expect(a.committed.map((c) => c.replace)).toEqual([false, false]);
    });
});

describe('SF3: a queued turn that takes another\'s place is joined where that one was', () => {
    it('though its own pause from the turn before is longer than a join', async () => {
        const a = app({ queue: true }); a.setVersion(2);
        await a.say('Explain how a hash map handles collisions.');
        await a.wait(3000);
        await a.say('In production.');
        await a.wait(5500);
        await a.say('On a budget.');
        await a.wait(4000);
        a.queue!.ended(1, 'completed');
        await a.wait(0);
        expect(a.committed).toHaveLength(2);
        expect(a.committed[1].joinsTurn).toBe(1);
    });
});

describe('2 to 1 after a silent follower', () => {
    it('the next question is still sent: the deduper does not take it for the first one', async () => {
        const a = app(); a.setVersion(2);
        await a.say('Explain how a hash map handles collisions.');
        await a.wait(4000);
        await a.say('Okay.');
        await a.wait(3000);
        a.setVersion(1);
        await a.say('What would the load factor be?');
        await a.wait(4000);
        expect(a.texts()).toEqual(['Explain how a hash map handles collisions.', 'Okay. What would the load factor be?']);
    });
});

/** Review of Version 1's port (8668a699): four ways a follower still lost a question, here with the spotter in main's order. */
describe('Version 2: a follow-up is answered when in doubt', () => {
    const v2 = () => { const a = app(); a.setVersion(2); return a; };
    const T1 = 'Explain how a hash map handles collisions.';

    it('the same words in the other direction are a new question', async () => {
        const a = v2();
        await a.say('Explain how you would migrate from Oracle to Postgres.');
        await a.wait(4000);
        await a.say('Explain how you would migrate from Postgres to Oracle.');
        await a.wait(6000);
        expect(a.committed).toHaveLength(2);
    });

    it('the first answer failed, then "Okay.": retried', async () => {
        const a = v2();
        await a.say(T1);
        await a.wait(4000);
        await a.fail(1);
        await a.say('Okay.');
        await a.wait(6000);
        expect(a.texts()).toEqual([T1, `${T1} Okay.`]);
    });

    it('the first was dropped as a duplicate, then "Okay.": the answered question is not answered again', async () => {
        const a = v2();
        const long = 'Explain how a hash map handles collisions and resizing under heavy load.';
        await a.say(long);
        await a.wait(12_000);
        await a.say(long);
        await a.wait(4000);
        expect(a.committed).toHaveLength(1);
        await a.say('Okay.');
        await a.wait(6000);
        expect(a.committed).toHaveLength(1);
    });
});

/**
 * The Deepgram backup inside Version 2 (and Version 1 of the same build): the real SttBackup feeds the same turn machine and
 * spotter. Times are from the lab: 4 Live's message ~1.1 s after the voice stop, the class's unanswered stop ~3 s after it.
 */
describe('the Deepgram backup in Version 2', () => {
    const boot = (v: 1 | 2 = 2) => { const a = app({ backup: true }); a.setVersion(v); return a; };
    type App = ReturnType<typeof boot>;
    /** The interviewer speaks and stops; Deepgram says nothing. */
    const speak = async (a: App, ms = 2000) => { await a.voice(true); await a.wait(ms); await a.voice(false); };
    /** One 4 Live message: its words, then its call. */
    const message = async (a: App, text: string, kind: 'question' | 'no' = 'question') => { await a.live4(text); await a.call4(kind, kind === 'question' ? 'behavioral' : undefined); };

    it('socket down: the words are in before the call of the same message is acted on; one answer, the whole question', async () => {
        const a = boot(); a.socketDown();
        await speak(a);
        await a.wait(1100);
        await message(a, TOPIC);
        expect(a.lines('[Spot] call=question')).toEqual(['[Spot] call=question id=1:c1 turn=1 afterStopMs=- used=yes why=no-stop']);
        await a.wait(15_000);
        expect(a.texts()).toEqual([TOPIC]);
        expect(a.asked).toHaveLength(0);
    });

    it('socket down, 4 Live says "no": the words enter, nothing is answered', async () => {
        const a = boot(); a.socketDown();
        await speak(a);
        await a.wait(1100);
        await message(a, 'So that is how the team is organised.', 'no');
        await a.wait(15_000);
        expect(a.committed).toHaveLength(0);
        expect(a.asked).toHaveLength(0);
    });

    it('open but silent: the call comes 2 s before the words; nothing goes out until they are in, then the whole question once', async () => {
        const a = boot();
        await speak(a);
        await a.wait(1100);
        await message(a, TOPIC);
        await a.wait(1800);
        expect(a.committed).toHaveLength(0);
        await a.unanswered();
        await a.wait(15_000);
        expect(a.texts()).toEqual([TOPIC]);
        expect(a.takeovers).toHaveLength(1);
        expect(a.asked).toHaveLength(0);
    });

    it("open but silent, and 3.1 reports it in other words before the words are in: one answer, 4 Live's words", async () => {
        const a = boot();
        await speak(a);
        await a.wait(1100);
        await message(a, TOPIC);
        await a.wait(400);
        await a.report31('What are your thoughts on regularisation?');
        expect(a.committed).toHaveLength(0);
        await a.wait(1400);
        await a.unanswered();
        await a.wait(15_000);
        expect(a.texts()).toEqual([TOPIC]);
    });

    it('a call whose words never come: nothing is dispatched, no empty question', async () => {
        const a = boot();
        await speak(a);
        await a.wait(1100);
        await a.call4('question');
        await a.wait(30_000);
        expect(a.committed).toHaveLength(0);
    });

    it("noise (our detector never stops) and a silent socket: the assumed stop lets the words in, one answer", async () => {
        const a = boot();
        await a.voice(true);
        await a.wait(3000);
        await message(a, TOPIC);
        expect(a.lines('[Spot] assumed-stop')).toHaveLength(1);
        await a.wait(3000);
        await a.unanswered();
        await a.wait(15_000);
        expect(a.texts()).toEqual([TOPIC]);
    });

    it('noise and a socket that is down: one answer', async () => {
        const a = boot(); a.socketDown();
        await a.voice(true);
        await a.wait(3000);
        await message(a, TOPIC);
        await a.wait(15_000);
        expect(a.texts()).toEqual([TOPIC]);
    });

    it('noise and a socket that is down: the next question is answered too', async () => {
        const a = boot(); a.socketDown();
        await a.voice(true);
        await a.wait(3000);
        await message(a, TOPIC);
        await a.wait(20_000);
        await message(a, 'Walk me through a zero downtime schema migration.');
        await a.wait(20_000);
        expect(a.texts()).toEqual([TOPIC, 'Walk me through a zero downtime schema migration.']);
    });

    const HEAD = 'How would you design a rate limiter for a public API?';
    const TAIL = 'and how would you handle bursts from one customer?';

    it('broke mid-question, the words before the dispatch: one answer with head and tail', async () => {
        const a = boot();
        await a.voice(true); await a.wait(1500); await a.final(HEAD); await a.wait(500);
        a.socketDown();
        await a.wait(500); await a.voice(false); await a.wait(1100);
        await message(a, `${HEAD} ${TAIL}`);
        await a.wait(15_000);
        expect(a.texts()).toEqual([`${HEAD} ${TAIL}`]);
    });

    for (const v of [2, 1] as const) {
        it(`Version ${v}: a tail after the head was answered goes out with its head, and replaces nothing`, async () => {
            const a = boot(v);
            await a.voice(true); await a.wait(1500); await a.final(HEAD); await a.wait(500); await a.voice(false);
            await a.wait(1100);
            await a.live4(`${HEAD} ${TAIL}`);
            if (v === 2) await a.call4('question');
            await a.wait(1900);
            expect(a.texts()).toEqual([HEAD]);
            await a.unanswered();
            await a.wait(15_000);
            expect(a.texts()).toEqual([HEAD, `${HEAD} ${TAIL}`]);
            expect(a.committed.map((c) => c.replace)).toEqual([false, false]);
        });
    }

    for (const v of [2, 1] as const) {
        it(`Version ${v}, Deepgram healthy: the same commits at the same times as with no backup`, async () => {
            const run = async (backup: boolean) => {
                vi.setSystemTime(1_000_000);
                const a = app({ backup }); a.setVersion(v);
                const say = async (dg: string, heard4: string, kind: 'question' | 'no') => {
                    await a.voice(true); await a.wait(1500); await a.interim(); await a.voice(false);
                    await a.wait(300); await a.final(dg);
                    await a.wait(800);
                    await a.live4(heard4);
                    if (v === 2) await a.call4(kind);
                    await a.wait(12_000);
                };
                await say(HEAD, `${HEAD} More words.`, 'question');
                await say(TOPIC, 'Right now your own thoughts on regularization please', 'question');
                await say('So that is how the team is organised.', 'So that is how the team is organised', 'no');
                // Noise: the detector never stops; Deepgram still answers the Finalize of the assumed stop.
                await a.voice(true); await a.wait(3000); await a.final('Explain how consistent hashing works.');
                await a.wait(800);
                await a.live4('Explain how consistent hashing works');
                if (v === 2) await a.call4('question');
                await a.wait(200); await a.final('Thank you.');
                await a.wait(20_000);
                await a.voice(false);
                await a.wait(20_000);
                return { committed: a.committed, at: a.dispatchedAt.map((t) => t - 1_000_000), asked: a.asked.length, takeovers: a.takeovers.length, statuses: a.statuses.length };
            };
            const without = await run(false);
            const withBackup = await run(true);
            expect(without.committed.length).toBeGreaterThanOrEqual(v === 2 ? 3 : 2);
            expect(withBackup).toEqual(without);
        });
    }
});

/**
 * Two faults at once: noise that never stops (our detector reports no stop) and a Deepgram socket that is open but sends
 * nothing. The real DeepgramStreamingSTT on a fake SDK, with audio flowing the whole time.
 */
describe('Version 2 in noise with a silent Deepgram socket', () => {
    type Live = { fire(e: string, a?: unknown): void };
    let lives: Live[] = [];
    let autoOpen = true;
    let openAfter = 200;
    const path = require.resolve('@deepgram/sdk');
    const prior = require.cache[path];
    beforeAll(() => {
        require.cache[path] = {
            id: path, filename: path, loaded: true, children: [], paths: [],
            exports: {
                createClient: () => ({ listen: { live: () => {
                    const h: Record<string, ((a?: unknown) => void)[]> = {};
                    const live = { on: (e: string, cb: (a?: unknown) => void) => { (h[e] ??= []).push(cb); }, send() { }, keepAlive() { }, finalize() { }, requestClose() { }, disconnect() { }, getReadyState: () => 1, fire: (e: string, a?: unknown) => (h[e] ?? []).forEach((f) => f(a)) };
                    lives.push(live);
                    if (autoOpen) setTimeout(() => live.fire('open'), openAfter);
                    return live;
                } } }),
                LiveTranscriptionEvents: { Open: 'open', Close: 'close', Error: 'error', Transcript: 'Results' },
            },
        } as never;
    });
    afterAll(() => { if (prior) require.cache[path] = prior; else delete require.cache[path]; });

    const Q1 = 'Right, now your own thoughts on regularisation, please.';
    const Q2 = 'Walk me through a zero downtime schema migration.';
    const Q3 = 'Tell me about a time you disagreed with your team.';
    const boot = async (o: { v?: 1 | 2; muteResume?: boolean } = {}) => {
        lives = [];
        autoOpen = true;
        openAfter = 200;
        const stt = new DeepgramStreamingSTT('k');
        stt.on('error', () => { });
        const a = app({ backup: true, stt, muteResume: o.muteResume });
        a.setVersion(o.v ?? 2);
        stt.start();
        setInterval(() => stt.write(Buffer.alloc(640)), 20);
        await a.wait(1000);
        /** The socket in use answers. */
        const res = async (text: string, isFinal = true) => { lives.at(-1)!.fire('Results', { is_final: isFinal, channel: { alternatives: [{ transcript: text, confidence: 0.9 }] } }); await a.wait(0); };
        const message = async (text: string) => { await a.live4(text); await a.call4('question', 'behavioral'); };
        return { ...a, res, message, sockets: () => lives.length, assumedStops: () => a.lines('[Spot] assumed-stop').length };
    };
    type Booted = Awaited<ReturnType<typeof boot>>;
    const noisy = async () => { const a = await boot(); await a.voice(true); await a.wait(8000); return a; };

    it('three questions in a row: three answers, none doubled, and the socket is replaced', async () => {
        const a = await noisy();
        for (const q of [Q1, Q2, Q3]) { await a.message(q); await a.wait(20_000); }
        expect(a.texts()).toEqual([Q1, Q2, Q3]);
        expect(a.committed.map((c) => c.replace)).toEqual([false, false, false]);
        expect(a.sockets()).toBeGreaterThanOrEqual(2);
    });

    it('one question is enough for the silent socket to be noticed and replaced', async () => {
        const a = await noisy();
        await a.message(Q1);
        await a.wait(15_000);
        expect(a.texts()).toEqual([Q1]);
        expect(a.sockets()).toBe(2);
    });

    it('the next question comes before the silence watch has given the socket up: both are answered', async () => {
        const a = await noisy();
        await a.message(Q1); await a.wait(8000);
        expect(a.sockets()).toBe(1);
        await a.message(Q2); await a.wait(20_000);
        // Q1's turn is still open this soon after it, so Q2 goes out as its follow-up, head and tail, as Version 2 does.
        expect(a.texts()).toEqual([Q1, `${Q1} ${Q2}`]);
        expect(a.committed[1].replace).toBe(false);
    });

    /** `gap` ms from the first call to the second; returns how long after its call the second answer went out. */
    const second = async (a: Booted, gap: number) => {
        await a.message(Q1); await a.wait(gap);
        const called = Date.now();
        await a.message(Q2); await a.wait(20_000);
        return a.dispatchedAt[1] - called;
    };

    it('a question waiting when the voice is due back is not held by it', async () => {
        for (const gap of [5650, 5800, 5990]) {
            const a = await noisy();
            expect(await second(a, gap)).toBeLessThan(1000);
            expect(a.committed).toHaveLength(2);
        }
    });

    it('a call that lands as the voice comes back: answered without waiting for another question', async () => {
        for (const gap of [6000, 6010, 6019]) {
            const a = await noisy();
            await a.message(Q1); await a.wait(gap); await a.message(Q2); await a.wait(20_000);
            expect(a.committed).toHaveLength(2);
            await a.message(Q3); await a.wait(20_000);
            expect(a.committed).toHaveLength(3);
        }
    });

    it('a call while a slow, silent replacement socket connects: it and every later question are answered', async () => {
        for (const gap of [10_100, 11_000]) {
            const a = await noisy();
            openAfter = 2000;
            await a.message(Q1); await a.wait(gap);
            expect(a.sockets()).toBe(2);
            for (const q of [Q2, Q3, Q1 + ' Again.', Q2 + ' Again.']) { await a.message(q); await a.wait(40_000); }
            expect(a.committed).toHaveLength(5);
        }
    });

    it('the socket goes silent after it answered a question in noise: the later ones are still answered', async () => {
        const a = await noisy();
        await a.res(Q1, false); await a.wait(1000); await a.message(Q1); await a.wait(170); await a.res(Q1);
        await a.wait(20_000);
        for (const q of [Q2, Q3]) { await a.message(q); await a.wait(20_000); }
        expect(a.texts()).toEqual([Q1, Q2, Q3]);
        expect(a.sockets()).toBeGreaterThanOrEqual(2);
    });

    it('4 Live calls twice for each question: still one answer each', async () => {
        const a = await noisy();
        for (const q of [Q1, Q2, Q3]) {
            await a.message(q); await a.wait(400); await a.call4('question');
            await a.wait(5000); await a.call4('question');
            await a.wait(4000); await a.call4('question');
            await a.wait(15_000);
        }
        expect(a.texts()).toEqual([Q1, Q2, Q3]);
    });

    /** A healthy socket between questions: an empty result, at the longest gap ever recorded (9.5 s, in quiet). */
    const idle = async (a: Booted) => { for (let i = 0; i < 2; i++) { await a.wait(9500); await a.res(''); } await a.wait(1000); };

    /** The replaced socket hears the interviewer: interim words, the final, then 4 Live's words and its call. */
    const healthy = async (a: Booted, dg: string, heard4: string) => {
        await a.wait(1000); await a.res(dg, false); await a.wait(1000); await a.res(dg);
        await a.wait(800); await a.message(heard4); await a.wait(170); await a.res('');   // the Finalize of the assumed stop is answered
        await idle(a);
    };

    it('the replacement socket never opens: every later question is still answered', async () => {
        const a = await noisy();
        autoOpen = false;
        for (const q of [Q1, Q2, Q3]) { await a.message(q); await a.wait(20_000); }
        expect(a.texts()).toEqual([Q1, Q2, Q3]);
    });

    it('after the socket is replaced and answers: normal behaviour returns', async () => {
        const a = await noisy();
        await a.message(Q1);
        await a.wait(15_000);
        expect(a.sockets()).toBe(2);
        await healthy(a, Q2, Q2);
        const takeovers = a.takeovers.length;
        await healthy(a, Q3, 'Tell me about a time you disagreed with a team');
        expect(a.texts()).toEqual([Q1, Q2, Q3]);
        expect(a.takeovers.length).toBe(takeovers);   // Deepgram's own words again
    });

    it('slow but healthy: the words come 4 to 5 s after the assumed stop, worded differently: one answer', async () => {
        for (const late of [4000, 5500]) {
            const a = await noisy();
            await a.message(Q1);
            await a.wait(late);
            await a.res('Right now your own thoughts on regularization please');
            await a.wait(20_000);
            expect(a.texts()).toEqual([Q1]);
            expect(a.sockets()).toBe(1);
        }
    });

    it('healthy, in noise: the same commits and assumed stops as without the resume, no takeover', async () => {
        const run = async (muteResume: boolean) => {
            vi.setSystemTime(1_000_000);
            const a = await boot({ muteResume });
            await a.voice(true); await a.wait(8000);
            for (const q of [Q1, Q2, Q3]) { await a.res(q, false); await a.wait(1000); await a.message(q); await a.wait(170); await a.res(q); await idle(a); }
            return { texts: a.texts(), at: a.dispatchedAt.map((t) => t - 1_000_000), assumed: a.assumedStops(), takeovers: a.takeovers.length, sockets: a.sockets() };
        };
        const before = await run(false);
        const after = await run(true);
        expect(before).toMatchObject({ texts: [Q1, Q2, Q3], assumed: 3, takeovers: 0, sockets: 1 });
        expect(after).toEqual(before);
    });

    it('silent socket in quiet: the same commits as without the resume', async () => {
        const run = async (muteResume: boolean) => {
            vi.setSystemTime(1_000_000);
            const a = await boot({ muteResume });
            for (const q of [Q1, Q2, Q3]) { await a.voice(true); await a.wait(2000); await a.voice(false); await a.wait(1100); await a.message(q); await a.wait(20_000); }
            return { texts: a.texts(), at: a.dispatchedAt.map((t) => t - 1_000_000), assumed: a.assumedStops(), takeovers: a.takeovers.length, sockets: a.sockets() };
        };
        const before = await run(false);
        const after = await run(true);
        expect(before.texts).toEqual([Q1, Q2, Q3]);
        expect(after).toEqual(before);
    });

    it('Version 1: the same commits and sockets as without the resume', async () => {
        const run = async (muteResume: boolean) => {
            vi.setSystemTime(1_000_000);
            const a = await boot({ v: 1, muteResume });
            await a.voice(true); await a.wait(8000);
            await a.message(Q1); await a.wait(20_000);
            await a.voice(false); await a.wait(1100); await a.message(Q2); await a.wait(20_000);
            return { texts: a.texts(), takeovers: a.takeovers.length, sockets: a.sockets() };
        };
        expect(await run(true)).toEqual(await run(false));
    });
});
