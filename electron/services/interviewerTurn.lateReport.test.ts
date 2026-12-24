import { describe, it, expect } from 'vitest';
import { createInterviewerTurn, type TurnDecision } from './interviewerTurn';

/**
 * D1 (24 Dec 2026, run n24a-vad items C08 C09 C12 C14 C16): the ear (3.1) reports an answered question again 13-20 s later in other
 * words, after its turn closed; that opened a second turn and a second answer. lateReport() says when such a source=live report is late.
 */
const T = 1_000_000;
type Machine = ReturnType<typeof createInterviewerTurn>;
const mk = (rescue = true): Machine => createInterviewerTurn(undefined, undefined, { revive: true, seal: true, rescue });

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

/** A voiced question, answered at T+4000, closed by T+20000 (sealed: "?"). */
function answered(m: Machine, opts: { vad?: boolean; commit?: boolean; queued?: boolean; text?: string } = {}): void {
    const vad = opts.vad ?? true;
    if (vad) m.speech(true, T);
    m.final(opts.text ?? Q, T + 2000);
    if (vad) m.speech(false, T + 2100);
    m.detected('whisper', T + 2200);
    const d = drain(m, T + 2200, T + 4000);
    expect(d.filter((x) => x.kind === 'dispatch')).toHaveLength(1);
    if (opts.queued) m.answerDue(1, T + 4000);
    else if (opts.commit ?? true) m.answered(1, T + 4000);
    expect(drain(m, T + 4000, T + 20000).map((x) => x.kind)).toEqual(['close']);
    expect(m.snapshot().open).toBe(false);
}

describe('D1 lateReport: a late report of an answered question', () => {
    it('answered, closed, no words, no voice: dropped with the voice and the age since the answer', () => {
        const m = mk();
        answered(m);
        expect(m.lateReport(T + 24000)).toEqual({ voiceMs: 0, sinceAnswerMs: 20000 });
    });

    it('a sealed turn whose answer is still queued counts as answered', () => {
        const m = mk();
        answered(m, { queued: true });
        expect(m.lateReport(T + 24000)).toMatchObject({ voiceMs: 0 });
    });

    it('an unsealed turn that was never committed (main dropped it) is not "answered"', () => {
        const m = mk();
        answered(m, { commit: false, text: 'Tell me how you would debug serving latency after invalidation.' });
        expect(m.lateReport(T + 24000)).toBeNull();
    });

    it('an unsealed committed answer counts', () => {
        const m = mk();
        answered(m, { text: 'Tell me how you would debug serving latency after invalidation.' });
        expect(m.lateReport(T + 24000)).not.toBeNull();
    });

    it('no turn ever answered: not dropped', () => {
        const m = mk();
        m.speech(false, T);
        expect(m.lateReport(T + 24000)).toBeNull();
    });

    it('a VAD that was never seen this meeting: not dropped', () => {
        const m = mk();
        answered(m, { vad: false });
        expect(m.lateReport(T + 24000)).toBeNull();
    });

    it('reset() forgets the VAD and the closed turn', () => {
        const m = mk();
        answered(m);
        m.reset();
        answered(m, { vad: false });
        expect(m.lateReport(T + 24000)).toBeNull();
    });

    it('a declined turn after the answer (not answered): the report goes through', () => {
        const m = mk();
        answered(m);
        m.final('Take a moment with that one.', T + 30000);
        const id = m.snapshot().id!;
        m.detected('whisper', T + 32000, 'not-a-question', id, 1, 0);
        drain(m, T + 32000, T + 60000);
        expect(m.snapshot().open).toBe(false);
        expect(m.lateReport(T + 61000)).toBeNull();
    });

    it('an open turn with a non-empty final: not dropped', () => {
        const m = mk();
        answered(m);
        m.final('And another thing', T + 30000);
        expect(m.lateReport(T + 31000)).toBeNull();
    });

    it('an open turn opened by voice: not dropped, however short the voice', () => {
        const m = mk();
        answered(m);
        m.speech(true, T + 30000);
        m.speech(false, T + 30100);
        expect(m.lateReport(T + 31000)).toBeNull();
    });

    it('a non-empty interim since the answered turn\'s dispatch: not dropped', () => {
        const m = mk();
        answered(m);
        m.interim();
        expect(m.lateReport(T + 24000)).toBeNull();
    });

    it('an absorbed late final since the dispatch counts as words too', () => {
        const m = mk();
        answered(m);
        expect(m.final('after a cache invalidation', T + 24000, { onsetAt: T + 1000, textSinceAt: T + 2000 })).toBe('absorbed');
        expect(m.lateReport(T + 25000)).toBeNull();
    });

    it('an empty final or interim-free silence is no words', () => {
        const m = mk();
        answered(m);
        expect(m.final('   ', T + 24000, { onsetAt: T + 1000, textSinceAt: T + 2000 })).toBe('absorbed');
        expect(m.lateReport(T + 25000)).not.toBeNull();
    });

    it('a new dispatch starts the words and the voice from zero', () => {
        const m = mk();
        answered(m);
        m.interim();
        m.speech(true, T + 30000);
        m.final('What is the difference between a pod and a deployment?', T + 32000);
        m.speech(false, T + 32100);
        m.detected('whisper', T + 32200);
        drain(m, T + 32200, T + 34000);
        m.answered(m.snapshot().id!, T + 34000);
        drain(m, T + 34000, T + 60000);
        expect(m.lateReport(T + 61000)).toEqual({ voiceMs: 0, sinceAnswerMs: 27000 });
    });

    // The transcriber is down and only 3.1 hears a real new question: the voice is on the answered turn while it is still open.
    it.each([[499, true], [500, false]])('%i ms of voice after the dispatch (on the still open answered turn): dropped = %s', (ms, dropped) => {
        const m = mk();
        m.speech(true, T);
        m.final(Q, T + 2000);
        m.speech(false, T + 2100);
        m.detected('whisper', T + 2200);
        drain(m, T + 2200, T + 4000);
        m.answered(1, T + 4000);
        m.speech(true, T + 5000);
        m.speech(false, T + 5000 + ms);
        drain(m, T + 5000 + ms, T + 40000);
        expect(m.snapshot().open).toBe(false);
        expect(m.lateReport(T + 41000) !== null).toBe(dropped);
    });

    it('two short blips add up; a voice still on counts up to now', () => {
        const m = mk();
        m.speech(true, T);
        m.final(Q, T + 2000);
        m.speech(false, T + 2100);
        m.detected('whisper', T + 2200);
        drain(m, T + 2200, T + 4000);
        m.answered(1, T + 4000);
        m.speech(true, T + 5000);
        m.speech(false, T + 5200);
        m.speech(true, T + 6000);
        expect(m.lateReport(T + 6100)).toBeNull();   // the answered turn still has its final
        m.speech(false, T + 6300);
        drain(m, T + 6300, T + 40000);
        expect(m.lateReport(T + 41000)).toBeNull();   // 200 + 300 = 500
    });

    it('a stale dispatched turn that no tick closed yet is closed first', () => {
        const m = mk();
        m.speech(true, T);
        m.final(Q, T + 2000);
        m.speech(false, T + 2100);
        m.detected('whisper', T + 2200);
        drain(m, T + 2200, T + 4000);
        m.answered(1, T + 4000);
        expect(m.lateReport(T + 30000)).not.toBeNull();
    });
});

describe('D1 lateReport: conditions that only show on a turn that is still open', () => {
    it('the open answered turn (its final is older than its dispatch) blocks the drop', () => {
        const m = mk();
        answered(m);
        m.final('What is the difference between a pod and a deployment?', T + 30000);
        m.detected('whisper', T + 30200);
        drain(m, T + 30200, T + 32000);
        expect(m.snapshot()).toMatchObject({ open: true, dispatched: true });
        expect(m.lateReport(T + 33000)).toBeNull();
    });

    it('a voice that is still on counts up to now (open turn the ear alone made)', () => {
        const m = mk();
        answered(m);
        m.liveClaim('Which database would you pick here?', T + 30000);
        m.detected('live', T + 30000);
        drain(m, T + 30000, T + 39000);
        expect(m.snapshot()).toMatchObject({ open: true, dispatched: true, finals: 0 });
        expect(m.lateReport(T + 39100)).not.toBeNull();
        m.speech(true, T + 39200);
        expect(m.lateReport(T + 39699)).not.toBeNull();
        expect(m.lateReport(T + 39700)).toBeNull();
    });
});
