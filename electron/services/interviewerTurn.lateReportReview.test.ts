import { describe, it, expect } from 'vitest';
import { createInterviewerTurn, type TurnDecision } from './interviewerTurn';
import { ChipDeduper } from './ChipDeduper';
import { AnswerOutcomeTracker } from './answerOutcome';
import { decideDispatch } from './detectionDispatch';
import { lateReportDrop, staleDrop } from './turnFeed';

/**
 * Review of the two 24 Dec rules (F1-F6). The principle: a question with NO answer is far worse than a double answer.
 */
const T = 1_000_000;
type Machine = ReturnType<typeof createInterviewerTurn>;
const mk = (): Machine => createInterviewerTurn(undefined, undefined, { revive: true, seal: true, rescue: true });

function drain(m: Machine, from: number, until: number): TurnDecision[] {
    const out: TurnDecision[] = [];
    let clock = from;
    for (let guard = 0; guard < 60; guard++) {
        let d = m.tick(clock);
        while (d.kind !== 'idle' && d.kind !== 'hold') { out.push(d); d = m.tick(clock); }
        const next = m.nextTimerAt(clock);
        if (next === null || next > until) break;
        clock = next;
    }
    return out;
}

const Q = 'How would you debug model serving latency after a cache invalidation?';
const Q2 = 'What is the difference between a pod and a deployment?';

/** A voiced question heard by the transcriber, dispatched by T0+4000. Returns its turn id. Nothing is committed. */
function dispatched(m: Machine, text = Q, t0 = T): number {
    m.speech(true, t0);
    m.final(text, t0 + 2000);
    m.speech(false, t0 + 2100);
    m.detected('whisper', t0 + 2200);
    expect(drain(m, t0 + 2200, t0 + 4000).filter((d) => d.kind === 'dispatch')).toHaveLength(1);
    return m.snapshot().id!;
}

/** dispatched + committed as main does it, then closed. */
function answeredAndClosed(m: Machine, text = Q, t0 = T): number {
    const id = dispatched(m, text, t0);
    m.answerDue(id, t0 + 4000);
    m.answered(id, t0 + 4000);
    drain(m, t0 + 4000, t0 + 20000);
    expect(m.snapshot().open).toBe(false);
    return id;
}

describe('F1 an answer that did not happen does not block the question', () => {
    it('a sealed turn whose dispatch main never committed is not "answered"', () => {
        const m = mk();
        dispatched(m);
        drain(m, T + 4000, T + 20000);
        expect(m.lateReport(T + 60000)).toBeNull();
    });

    it('answerDue alone (answer queued) counts', () => {
        const m = mk();
        const id = dispatched(m);
        m.answerDue(id, T + 4000);
        drain(m, T + 4000, T + 20000);
        expect(m.lateReport(T + 24000)).toEqual({ voiceMs: 0, sinceAnswerMs: 20000 });
    });

    it('a failure takes it back, on the open turn and on the closed one', () => {
        const open = mk();
        const a = dispatched(open);
        open.answerDue(a, T + 4000);
        open.answerFailed(a, T + 5000);
        drain(open, T + 5000, T + 40000);
        expect(open.lateReport(T + 41000)).toBeNull();
        const closed = mk();
        const b = answeredAndClosed(closed);
        closed.answerFailed(b, T + 21000);
        expect(closed.lateReport(T + 60000)).toBeNull();
    });

    it('a failed turn that is no longer the last closed one blocks the drop for 30 s', () => {
        const m = mk();
        const first = answeredAndClosed(m);
        answeredAndClosed(m, Q2, T + 30000);
        m.answerFailed(first, T + 51000);
        expect(m.lateReport(T + 81000)).toBeNull();
        expect(m.lateReport(T + 81001)).not.toBeNull();
    });

    it('the whole chain: answer fails -> un-marked -> the ear reports it again -> answered', () => {
        const m = mk();
        const dedup = new ChipDeduper({ now: () => clock });
        const outcome = new AnswerOutcomeTracker();
        let clock = T;
        // main: the dispatch is admitted, marked and committed
        const id = dispatched(m);
        clock = T + 4000;
        const first = dedup.admit({ question: Q, source: 'whisper', anchor: Q });
        dedup.markAnswered(first.id);
        m.answerDue(id, clock);
        m.answered(id, clock);
        outcome.dispatched(id, first.id);
        // main: suggested_answer_end failed
        clock = T + 7000;
        const unmark = outcome.ended(id, 'failed', 1, false);
        expect(unmark).toBe(first.id);
        dedup.unmarkAnswered(unmark);
        m.answerFailed(id, clock);
        drain(m, T + 7000, T + 25000);
        // main: the ear reports the question again, no new voice
        clock = T + 26000;
        const report = { question: Q, source: 'live' as const, anchor: Q };
        expect(dedup.answeredDuplicate(report)).toBeNull();
        expect(lateReportDrop(m, { ...report, verdict: 'unverifiable' }, clock, () => {})).toBe(false);
        m.liveClaim(Q, clock);
        m.detected('live', clock, undefined, undefined, undefined, undefined, Q);
        const d = drain(m, clock, clock + 20000).filter((x) => x.kind === 'dispatch');
        expect(d).toHaveLength(1);
        expect(decideDispatch('auto', dedup.admit({ question: Q, source: 'live', anchor: Q }))).toBe('answer');
    });
});

describe('F2 the transcriber is down: two questions close together', () => {
    it('the second one, spoken before the first was dispatched from the ear, is not swallowed', () => {
        const m = mk();
        answeredAndClosed(m);
        // Q1 and Q2 are only heard by the ear; Q2 is spoken before Q1's late report dispatches
        m.speech(true, T + 30000);
        m.speech(false, T + 32000);
        m.liveClaim('Which database would you pick here?', T + 33000);
        m.detected('live', T + 33000);
        m.speech(true, T + 33100);
        m.speech(false, T + 37100);
        const d = drain(m, T + 37100, T + 46000).filter((x) => x.kind === 'dispatch');
        expect(d).toHaveLength(1);
        m.answerDue(m.snapshot().id ?? 2, T + 46000);
        drain(m, T + 46000, T + 90000);
        expect(m.lateReport(T + 91000)).toBeNull();
    });
});

describe('F3 an unanswered question is never a "late report"', () => {
    it('Q2 declined, Q3 answered, then the ear reports Q2 within 30 s of its close: kept', () => {
        const m = mk();
        answeredAndClosed(m);
        m.final('Suppose traffic triples overnight.', T + 30000);
        m.detected('whisper', T + 30500, 'not-a-question', m.snapshot().id!, 1, 0);
        drain(m, T + 30500, T + 38500);
        expect(m.snapshot().open).toBe(false);   // closed unanswered at T+38500
        answeredAndClosed(m, Q2, T + 40000);
        expect(m.lateReport(T + 68500)).toBeNull();
        expect(m.lateReport(T + 68501)).not.toBeNull();
    });

    it('a sealed head main dropped, closed by the next words, counts as closed unanswered', () => {
        const m = mk();
        dispatched(m);                             // sealed, never committed
        m.final(Q2, T + 5000);                     // seal-closes it
        m.detected('whisper', T + 5100);
        drain(m, T + 5100, T + 8000);
        m.answerDue(m.snapshot().id!, T + 8000);
        drain(m, T + 8000, T + 20000);
        expect(m.lateReport(T + 24000)).toBeNull();
    });
});

describe('F4 D2 asks the ear\'s own words too', () => {
    const HEAD = 'How would you shard Kafka consumers?';
    const STATEMENT = 'Take your time, consider the ordering guarantee carefully.';
    function halves(m: Machine): void {
        answeredAndClosed(m, HEAD);
        m.final(STATEMENT, T + 30000);
        m.detected('whisper', T + 31000, 'not-a-question', m.snapshot().id!, 1, 0);
    }

    it('the anchor slid onto the following statement but the ear said the answered question: stays dropped', () => {
        const m = mk();
        halves(m);
        expect(staleDrop(m, { source: 'live', question: STATEMENT, anchor: STATEMENT, liveText: HEAD }, true, T + 33000, () => {})).toEqual({ tick: false });
    });

    it('both the anchor and the ear\'s words pass: revived', () => {
        const m = mk();
        halves(m);
        expect(staleDrop(m, { source: 'live', question: STATEMENT, anchor: STATEMENT, liveText: 'consider the ordering guarantee carefully' }, true, T + 33000, () => {})).toEqual({ tick: true });
    });

    it('the anchor failing still blocks, whatever the ear said', () => {
        const m = mk();
        halves(m);
        expect(m.rescueLive(T + 33000, HEAD, 'consider the ordering guarantee carefully')).toBeUndefined();
    });
});

describe('F5 the live rescue keeps a newer turn only the ear heard', () => {
    const TAIL = 'Assume the ordering guarantee must survive rebalancing across regions.';
    it('an open turn with a live claim and no finals is not thrown away', () => {
        const m = mk();
        answeredAndClosed(m);
        m.final(TAIL, T + 30000);
        m.detected('whisper', T + 31000, 'not-a-question', m.snapshot().id!, 1, 0);
        drain(m, T + 31000, T + 39000);
        m.liveClaim('Which database would you pick here?', T + 40000);
        m.detected('live', T + 40000);
        const id = m.snapshot().id;
        expect(m.rescueLive(T + 41000, TAIL, TAIL)).toBeUndefined();
        expect(m.snapshot()).toMatchObject({ id, live: 1, finals: 0 });
    });
});

describe('F6 the voice marks on a turn', () => {
    it('a voice that carries over a seal keeps the new turn "opened by voice"', () => {
        const m = mk();
        answeredAndClosed(m);
        const id = dispatched(m, Q2, T + 30000);
        m.answerDue(id, T + 34000);
        m.speech(true, T + 34500);                 // voice on, still on
        m.liveClaim('Which database would you pick here?', T + 34600);   // seal-closes the answered turn
        expect(m.snapshot()).toMatchObject({ finals: 0, speaking: true });
        expect(m.lateReport(T + 34700)).toBeNull();   // 200 ms of voice: only the open turn's "opened by voice" blocks the drop
    });

    it('a supersede takes a new voice baseline', () => {
        const m = mk();
        const id = dispatched(m, 'Tell me about your approach to sharding.');
        m.answerDue(id, T + 4000);
        m.speech(true, T + 5000);
        m.final('and how you rebalance it.', T + 6000);
        m.speech(false, T + 6100);
        expect(drain(m, T + 6100, T + 9000).filter((d) => d.kind === 'supersede')).toHaveLength(1);
        drain(m, T + 9000, T + 40000);
        expect(m.lateReport(T + 41000)).toMatchObject({ voiceMs: 0 });
    });
});

describe('F3/F5 edges', () => {
    it('reset() forgets the unanswered mark', () => {
        const m = mk();
        const id = answeredAndClosed(m);
        m.answerFailed(id, T + 21000);
        m.reset();
        answeredAndClosed(m);
        expect(m.lateReport(T + 24000)).not.toBeNull();
    });

    it('a declined turn that holds a live claim is still revived', () => {
        const TAIL = 'Assume the ordering guarantee must survive rebalancing across regions.';
        const m = mk();
        answeredAndClosed(m);
        m.final(TAIL, T + 30000);
        m.detected('whisper', T + 31000, 'not-a-question', m.snapshot().id!, 1, 0);
        m.liveClaim('Which database would you pick here?', T + 31500);
        expect(m.rescueLive(T + 32000, TAIL, TAIL)).toMatchObject({ outcome: 'revived' });
    });
});
