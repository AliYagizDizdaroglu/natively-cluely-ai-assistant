import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createInterviewerTurn, type TurnDecision } from './interviewerTurn';
import { ChipDeduper } from './ChipDeduper';
import { reconcileLiveQuestion, reconcileWindowMs, type RecentSpeech, type ReconcileVerdict } from './questionReconcile';
import { QuestionDetector } from './QuestionDetector';
import { pickTurnDetection, turnDispatchInput, dropsAsLiveFragment } from './turnDispatch';
import { isSmallTalk } from './smallTalk';
import { followerDispatch } from './follower';
import { isAnswerFailure } from './answerOutcome';
import { answerStart, commitAnswer, commitSupersede, lateReportDrop, type CommitDeps, type CommitDetection } from './turnFeed';
import { createAnswerQueue } from './answerQueue';
import { applyLiveQuestion, applyAnswerToken, applyFinalAnswer, type AnswerMessage } from '../../src/lib/answerMessages';

/**
 * Version 1's follower wiring: the real turn machine, ChipDeduper, QuestionDetector (text rule), answer queue and renderer reducers,
 * chained in main.ts's order (main.ts itself cannot be imported; the last block pins its source). Fake clock, no network.
 */
beforeEach(() => { vi.useFakeTimers(); vi.spyOn(console, 'log').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

type Intent = 'verbal' | 'coding' | 'behavioral';
interface Input extends CommitDetection { question: string; intent: Intent; source: 'live' | 'whisper'; anchor?: string; verdict: ReconcileVerdict; turnDispatch?: true; textFromLive?: boolean; liveText?: string; follower?: true; replacesTurn?: number }

function app(o: { follow?: boolean; queue?: boolean } = {}) {
    const follow = o.follow ?? true;
    const logs: string[] = [];
    const log = (l: string) => { logs.push(l); };
    const turn = createInterviewerTurn(undefined, undefined, { revive: true, seal: true, rescue: true, split: () => follow });
    let sentType: { turn: number; intent: Intent } | null = null;
    const deduper = new ChipDeduper();
    const recent: RecentSpeech[] = [];
    const committed: { question: string; intent: string; replace: boolean; turnId?: number }[] = [];
    let rows: AnswerMessage[] = [];
    let rowId = 0;
    const dedupOf = new Map<number, number>();
    let turnSeenId: number | null = null;
    let turnDetection: Input | null = null;
    let turnDedupId: number | undefined;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let classifies = 0;
    const queue = o.queue ? createAnswerQueue({ now: Date.now, setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as never), log, stallMs: 0, startStallMs: 0, onNoFirstToken: () => {}, typedHoldMaxMs: 60_000 }) : null;

    function sync() {
        const id = turn.snapshot().id;
        if (id === turnSeenId) return;
        turnSeenId = id; turnDetection = null; turnDedupId = undefined;
    }
    let lastReplace = false;
    const deps = (): CommitDeps => ({
        broadcast: (_c, p) => {
            lastReplace = p.replace === true;
            rows = applyLiveQuestion(rows, p.question, p.replace === true, () => `q${++rowId}`);
        },
        turnAnswered: (id, at) => turn.answered(id, at),
        noteAnswered: () => {},
        routerAnswered: () => {},
        outcomeDispatched: () => {},
        answerDetection: async (d) => { committed.push({ question: d.question, intent: (d as Input).intent, replace: lastReplace, turnId: d.turnId }); },
        now: Date.now,
        logError: log,
    });
    function dispatch(d: Input) {
        if (dropsAsLiveFragment(d)) return;
        if (isSmallTalk(d.question)) { log(`drop smalltalk turn=${d.turnId}`); return; }
        if (!d.turnDispatch) {   // the mark block (Auto)
            const now = Date.now();
            if (deduper.answeredDuplicate({ question: d.question, source: d.source, anchor: d.anchor })) return;
            if (lateReportDrop(turn, d, now, log)) return;
            if (d.source === 'live') turn.liveClaim(d.liveText ?? d.question, now);
            turn.detected(d.source, now, undefined, undefined, undefined, undefined, d.source === 'live' ? (d.liveText ?? d.question) : d.question);
            sync();
            turnDetection = pickTurnDetection(turnDetection, d);
            tick();
            return;
        }
        const candidate = { question: d.question, source: d.source, anchor: d.anchor };
        const v = d.follower ? deduper.admitFollower(candidate) : deduper.admit(candidate);
        if (!v.admitted) { log(`drop duplicate turn=${d.turnId}`); return; }
        turnDedupId = v.id; deduper.markAnswered(v.id);
        if (d.turnDispatch && d.turnId != null) sentType = { turn: d.turnId, intent: d.intent };
        const dedupId = v.id!, id = d.turnId;
        if (id != null) { dedupOf.set(id, dedupId); turn.answerDue(id, Date.now()); }
        commitAnswer(queue, id, answerStart(deps(), d, dedupId, 'fresh'), () => { deduper.unmarkAnswered(dedupId); if (id != null) turn.answerFailed(id, Date.now()); }, d.replacesTurn);
    }
    const detector = new QuestionDetector({
        client: { detect: async () => null },   // NO_GROQ: the text rule
        snapshotProvider: { getRecentInterviewerTranscript: () => recent.map((r) => r.text).join(' '), getContextSnapshot: () => '' },
        onChip: (c) => dispatch({ question: c.question, intent: c.intent, source: 'whisper', anchor: c.question, verdict: 'match' }),
    });
    function act(d: TurnDecision) {
        if (d.kind === 'classify') {
            classifies++;
            void detector.detectNow(d.text).then((verdict) => { turn.detected('whisper', Date.now(), verdict, d.turn, d.finals, d.live); tick(); });
        } else if (d.kind === 'dispatch' || d.kind === 'supersede') {
            const base: Input = turnDetection ?? { question: d.text, intent: 'verbal', source: 'whisper', anchor: d.text, verdict: 'match' };
            const input = turnDispatchInput(base, d, turn.snapshot().id) as Input;
            if (d.kind === 'supersede') {
                if (turnDedupId === undefined) { dispatch(input); return; }
                deduper.extend(turnDedupId, d.text);
                if (input.turnId != null) turn.answerDue(input.turnId, Date.now());
                commitSupersede(queue, input.turnId, { inPlace: answerStart(deps(), input, turnDedupId, 'inPlace'), fresh: answerStart(deps(), input, turnDedupId, 'fresh') });
                return;
            }
            if (d.follows) {
                if (followerDispatch(d.follows, input, { turn, spotter: null, queue, leaderIntent: sentType?.turn === d.follows.turn ? sentType.intent : undefined, detected: turnDetection?.intent, now: Date.now(), log }) === 'skip') return;
                if (sentType?.turn !== d.follows.turn) delete input.follower;
            }
            dispatch(input);
        } else if (d.kind === 'close') {
            turnDetection = null; turnDedupId = undefined; turnSeenId = null;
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
    const final = async (text: string) => {
        const at = Date.now();
        recent.push({ text, at, final: true });
        turn.final(text, at);
        detector.onTranscriptFinal({ speaker: 'interviewer', text, timestamp: at, final: true });
        tick();
        await wait(0);
    };
    /** A stretch of voice with interim words, then the stop and the final. */
    const say = async (text: string, ms = 1500) => {
        turn.speech(true, Date.now()); tick();
        await wait(ms);
        turn.interim();
        turn.speech(false, Date.now()); tick();
        await final(text);
    };
    const report31 = async (question: string, intent: Intent = 'verbal') => {
        const r = reconcileLiveQuestion(question, recent.filter((s) => s.at >= Date.now() - reconcileWindowMs(question)));
        dispatch({ question: r.text, intent: r.verdict === 'replaced' ? 'verbal' : intent, source: 'live', anchor: r.anchor ?? undefined, verdict: r.verdict, liveText: question });
        await wait(0);
    };
    /** A detector chip arriving on its own. */
    const chip = async (question: string, intent: Intent = 'verbal') => { dispatch({ question, intent, source: 'whisper', anchor: question, verdict: 'match' }); await wait(0); };
    // main's answer events: send() (token and final reach the renderer) and the suggested_answer_end handler.
    const token = async (id: number, text: string) => { turn.answerShown(id); rows = applyAnswerToken(rows, text, false, () => `a${++rowId}`, undefined, { turnId: id }); queue?.token(id); await wait(0); };
    const done = async (id: number, text: string) => {
        turn.answerShown(id);
        rows = applyFinalAnswer(rows, false, (s) => ({ ...(s ?? { id: `a${++rowId}`, role: 'system', intent: 'what_to_answer' }), text, isStreaming: false } as AnswerMessage), { turnId: id });
        queue?.ended(id, 'completed');
        await wait(0);
    };
    const fail = async (id: number) => {
        if (isAnswerFailure('failed', 1)) turn.answerNeverShown(id);
        queue?.ended(id, 'failed');
        deduper.unmarkAnswered(dedupOf.get(id)!);
        turn.answerFailed(id, Date.now());
        await wait(0);
    };
    /** A typed question cuts the answer: main's end handler gets 'aborted' with a generation id. */
    const cut = async (id: number) => {
        turn.answerNeverShown(id);
        queue?.ended(id, 'aborted');
        await wait(0);
    };
    return {
        say, final, wait, report31, chip, token, done, fail, cut, committed, logs,
        classifies: () => classifies,
        texts: () => committed.map((c) => c.question),
        rows: () => rows.map((r) => ({ role: r.role, text: r.text })),
        lines: (p: string) => logs.filter((l) => l.startsWith(p)),
    };
}

const T1 = 'Explain how a hash map handles collisions.';   // no "?": unsealed

/** T1 asked and answered (its text on screen and complete). */
async function answeredT1(o: Parameters<typeof app>[0] = {}, first = T1) {
    const a = app(o);
    await a.say(first);
    await a.wait(4000);
    expect(a.committed).toHaveLength(1);
    await a.done(1, 'ANSWER ONE');
    return a;
}

describe('a follow-up on an answered turn', () => {
    it('switch off: today, the answer on screen is replaced', async () => {
        const a = await answeredT1({ follow: false });
        await a.say('Assume ten million users.');
        await a.wait(4000);
        expect(a.committed.map((c) => c.replace)).toEqual([false, true]);
        expect(a.rows().filter((r) => r.role === 'user')).toHaveLength(1);
    });

    it('a constraint: its own row, the first answer untouched', async () => {
        const a = await answeredT1();
        await a.say('Assume ten million users.');
        await a.wait(4000);
        expect(a.texts()).toEqual([T1, `${T1} Assume ten million users.`]);
        expect(a.committed.map((c) => c.replace)).toEqual([false, false]);
        await a.token(2, 'ANSWER');
        await a.done(2, 'ANSWER TWO');
        expect(a.rows()).toEqual([
            { role: 'user', text: `🎙 ${T1}` }, { role: 'system', text: 'ANSWER ONE' },
            { role: 'user', text: `🎙 ${T1} Assume ten million users.` }, { role: 'system', text: 'ANSWER TWO' },
        ]);
    });

    it('its own question goes with its own words', async () => {
        const a = await answeredT1();
        await a.say('What happens when the table is resized?');
        await a.wait(4000);
        expect(a.texts()[1]).toBe('What happens when the table is resized?');
    });

    for (const own of ['Okay.', 'Take your time.', 'How are you doing today?']) {
        it(`asks nothing, nothing is sent: ${own}`, async () => {
            const a = await answeredT1();
            await a.say(own);
            await a.wait(6000);
            expect(a.texts()).toEqual([T1]);
        });
    }

    it('the same question again, its answer on screen: nothing', async () => {
        const a = await answeredT1();
        await a.say(T1);
        await a.wait(6000);
        expect(a.texts()).toEqual([T1]);
    });

    it('the same question again after its answer failed: answered', async () => {
        const a = app();
        await a.say(T1);
        await a.wait(4000);
        await a.fail(1);
        await a.say(T1);
        await a.wait(6000);
        expect(a.texts()).toEqual([T1, `${T1} ${T1}`]);   // joined, as today's replacement sends it
    });

    it('the same words in the other direction: a new question, answered', async () => {
        const a = await answeredT1({}, 'Explain how you would migrate from Oracle to Postgres.');
        await a.say('Explain how you would migrate from Postgres to Oracle.');
        await a.wait(6000);
        expect(a.committed).toHaveLength(2);
    });

    for (const own of ['Okay.', 'How are you doing today?']) {
        it(`the first answer failed, then "${own}": retried, as today`, async () => {
            const a = app();
            await a.say(T1);
            await a.wait(4000);
            await a.fail(1);
            await a.say(own);
            await a.wait(6000);
            expect(a.texts()).toEqual([T1, `${T1} ${own}`]);
        });
    }

    it('a failed answer two turns back is still remembered after a silent follower', async () => {
        const a = app();
        await a.say(T1);
        await a.wait(4000);
        await a.token(1, 'PARTIAL');
        await a.say('Okay.');        // pending answer with text on screen: nothing
        await a.wait(4000);
        expect(a.committed).toHaveLength(1);
        await a.fail(1);
        await a.say('Okay.');
        await a.wait(6000);
        expect(a.committed).toHaveLength(2);
    });

    it('the first answer was cut after a few words, the question repeated: answered', async () => {
        const a = app();
        await a.say(T1);
        await a.wait(4000);
        await a.token(1, 'PARTIAL');
        await a.cut(1);
        await a.say(T1);
        await a.wait(6000);
        expect(a.committed).toHaveLength(2);
    });

    it("the leader's type is kept", async () => {
        const a = await answeredT1({}, 'Write a function that reverses a linked list.');
        await a.say('Without using extra memory.');
        await a.wait(4000);
        expect(a.committed.map((c) => c.intent)).toEqual(['coding', 'coding']);
    });
});

describe('the answer queue', () => {
    it('the second waits while the first streams, the first row untouched; then it gets its own row', async () => {
        const a = app({ queue: true });
        await a.say(T1);
        await a.wait(4000);
        await a.token(1, 'ANSWER ');
        await a.say('Assume ten million users.');
        await a.wait(4000);
        expect(a.committed).toHaveLength(1);
        expect(a.rows()).toEqual([{ role: 'user', text: `🎙 ${T1}` }, { role: 'system', text: 'ANSWER ' }]);
        await a.done(1, 'ANSWER ONE');
        expect(a.committed).toHaveLength(2);
        await a.token(2, 'ANSWER TWO');
        expect(a.rows()).toEqual([
            { role: 'user', text: `🎙 ${T1}` }, { role: 'system', text: 'ANSWER ONE' },
            { role: 'user', text: `🎙 ${T1} Assume ten million users.` }, { role: 'system', text: 'ANSWER TWO' },
        ]);
    });

    it('queue off: the second starts at once, the first keeps its partial text in its own row', async () => {
        const a = app();
        await a.say(T1);
        await a.wait(4000);
        await a.token(1, 'PARTIAL');
        await a.say('Assume ten million users.');
        await a.wait(4000);
        await a.token(2, 'ANSWER TWO');
        expect(a.rows()).toEqual([
            { role: 'user', text: `🎙 ${T1}` }, { role: 'system', text: 'PARTIAL' },
            { role: 'user', text: `🎙 ${T1} Assume ten million users.` }, { role: 'system', text: 'ANSWER TWO' },
        ]);
    });

    it('a third part joins while the second waits: it takes its place, a started answer is never touched', async () => {
        const a = app({ queue: true });
        await a.say(T1);
        await a.wait(4000);
        await a.say('Assume ten million users.');
        await a.wait(4000);
        await a.say('On a budget.');
        await a.wait(4000);
        expect(a.committed).toHaveLength(1);
        await a.done(1, 'ANSWER ONE');
        await a.done(3, 'ANSWER THREE');
        expect(a.texts()).toEqual([T1, `${T1} Assume ten million users. On a budget.`]);
        expect(a.lines('[Main] answer queue: merged turn=2 into=3')).toHaveLength(1);
    });

    it('the first fails while the second waits: the second still goes out', async () => {
        const a = app({ queue: true });
        await a.say(T1);
        await a.wait(4000);
        await a.say('Assume ten million users.');
        await a.wait(4000);
        await a.fail(1);
        expect(a.texts()).toEqual([T1, `${T1} Assume ten million users.`]);
    });
});

describe("Version 1's own cases", () => {
    const LONG = 'Explain how a hash map handles collisions and resizing under heavy load.';

    it('the first was dropped as a duplicate, then a statement: dropped, as today', async () => {
        const texts: string[][] = [];
        for (const follow of [false, true]) {
            const a = await answeredT1({ follow }, LONG);
            await a.wait(12_000);
            await a.say(LONG);
            await a.wait(4000);
            expect(a.texts()).toEqual([LONG]);
            await a.say('Using chaining.');
            await a.wait(4000);
            texts.push(a.texts());
        }
        expect(texts[0]).toEqual([LONG]);
        expect(texts[1]).toEqual([LONG]);
    });

    it('the first was dropped as small talk, then a real question: answered', async () => {
        const a = app();
        await a.say('How are you doing today.');
        await a.wait(4000);
        expect(a.committed).toHaveLength(0);
        await a.say('Explain how a bloom filter works.');
        await a.wait(6000);
        expect(a.texts()).toHaveLength(1);
        expect(a.texts()[0]).toContain('bloom filter');
    });

    it("the detector's chip of both parts, after the second went out, opens nothing", async () => {
        const a = await answeredT1();
        await a.say('Assume ten million users.');
        await a.wait(4000);
        await a.done(2, 'ANSWER TWO');
        await a.chip(`${T1} Assume ten million users.`);
        await a.wait(15_000);
        expect(a.committed).toHaveLength(2);
    });

    it('a late 3.1 report after an empty follower opens nothing', async () => {
        const a = await answeredT1();
        await a.say('Okay.');
        await a.wait(4000);
        await a.report31(T1);
        await a.wait(15_000);
        expect(a.committed).toHaveLength(1);
    });

    it('the same after its turn closed, worded so the duplicate check does not know it: still a late report', async () => {
        const a = await answeredT1();
        await a.say('Okay.');
        await a.wait(15_000);
        await a.report31('How are clashing keys dealt with in a dictionary?');
        await a.wait(15_000);
        expect(a.committed).toHaveLength(1);
        expect(a.logs.some((l) => l.includes('reason=late-report'))).toBe(true);
    });

    it('the classify call is never made for a follower', async () => {
        const a = await answeredT1();
        const before = a.classifies();
        await a.say('Using open addressing.');
        await a.wait(4000);
        expect(a.committed).toHaveLength(2);
        expect(a.classifies()).toBe(before);
    });
});

/** main.ts cannot be imported: source pins for each of its follower lines. */
describe('main.ts wiring', () => {
    const read = (f: string) => fs.readFileSync(path.resolve(__dirname, f), 'utf8').replace(/\r\n/g, '\n');
    const src = read('../main.ts');
    const between = (from: string, to: string) => {
        const a = src.indexOf(from);
        const b = src.indexOf(to, a + from.length);
        expect(a, from).toBeGreaterThan(-1);
        expect(b, to).toBeGreaterThan(a);
        return src.slice(a, b);
    };
    const before = (s: string, first: string, then: string) => {
        expect(s, first).toContain(first);
        expect(s, then).toContain(then);
        expect(s.indexOf(first)).toBeLessThan(s.indexOf(then));
    };

    it('the switch is read once, drives the machine and is logged at startup', () => {
        expect(src).toContain('private readonly turnFollowOn = turnFollowEnabled();');
        before(src, 'private readonly turnFollowOn = turnFollowEnabled();', 'createInterviewerTurn(turnConstantsFromEnv()');
        expect(src).toContain('rescue: this.turnRescueOn, split: () => this.turnFollowOn });');
        expect(src).toContain('console.log(describeTurnFollowAtStartup())');
        expect(read('../archive/setupInfo.ts')).toContain("'NATIVELY_TURN_FOLLOW'");
    });
    it('a follower is prepared before anything commits, and keeps the duplicate check when its leader was never answered', () => {
        const dispatch = between("case 'dispatch': {", "case 'supersede': {");
        before(dispatch, 'if (d.follows) {', 'this.liveRouter?.noteInterviewerQuestion();');
        before(dispatch, "}) === 'skip') return;", 'if (this.sentType?.turn !== d.follows.turn) delete input.follower;');
        before(dispatch, 'if (this.sentType?.turn !== d.follows.turn) delete input.follower;', 'this.liveRouter?.noteInterviewerQuestion();');
        before(dispatch, "}) === 'skip') return;", 'this.liveRouter?.noteInterviewerQuestion();');
        before(dispatch, 'this.liveRouter?.noteInterviewerQuestion();', 'this.dispatchDetection(input);');
        expect(dispatch).toContain('spotter: null, queue: this.answerQueue,');
        expect(dispatch).toContain('leaderIntent: this.sentType?.turn === d.follows.turn ? this.sentType.intent : undefined,');
        expect(dispatch).toContain('detected: this.turnDetection?.intent,');
        expect(dispatch).toContain('if (d.live.length === 0 && !d.follows) this.liveRouter?.noteDetectorOnlyQuestion();');
    });
    it('sentType is set only where a turn is really answered, and cleared on reset', () => {
        const d = between('private dispatchDetection(d: DetectionInput)', '\n  }\n');
        before(d, '// answer — mark first', 'if (d.turnDispatch && d.turnId != null) this.sentType = { turn: d.turnId, intent: d.intent };');
        expect(src.match(/this\.sentType = (?!null)/g)).toHaveLength(1);
        expect(between('private resetTurn(): void {', '\n  }\n')).toContain('this.sentType = null;');
    });
    it('the deduper takes a follower as it is; the queue gets the turn it replaces', () => {
        const d = between('private dispatchDetection(d: DetectionInput)', '\n  }\n');
        expect(d).toContain('const verdict = d.follower ? this.chipDeduper.admitFollower(candidate) : this.chipDeduper.admit(candidate);');
        expect(d).toContain('}, d.replacesTurn);');
    });
    it('a supersede with the switch on is logged as an error, then runs', () => {
        before(between("case 'supersede': {", "case 'close':"), "if (this.turnFollowOn) console.error(`[Spot] error supersede-in-v2 turn=${input.turnId ?? '-'}`);", 'commitSupersede(');
    });
    it('the machine learns what is on screen', () => {
        before(between('const send = (o: Outbound) => {', '\n    }\n'), 'if (!win) return', "if (o.ch !== 'source' && o.p.turnId !== undefined) this.turn.answerShown(o.p.turnId)");
        before(between("this.intelligenceManager.on('suggested_answer_end'", "this.intelligenceManager.on('refined_answer_token'"),
            "if (turnId != null && kind !== 'completed') this.turn.answerNeverShown(turnId)", 'this.routerWiring.onEnd(turnId, kind)');
        expect(between('public forgetShownAnswers(', '\n  }\n')).toContain('this.turn.forgetShown()');
        expect(read('../ipcHandlers.ts')).toMatch(/intelligenceManager\.reset\(\);\n\s+appState\.forgetShownAnswers\(\);/);
    });
});
