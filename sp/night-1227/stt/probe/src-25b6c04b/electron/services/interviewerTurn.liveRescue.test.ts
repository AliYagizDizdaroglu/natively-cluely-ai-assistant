import { describe, it, expect } from 'vitest';
import { createInterviewerTurn, type TurnDecision } from './interviewerTurn';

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
function answered(m: Machine, opts: { vad?: boolean; commit?: boolean; text?: string } = {}): void {
    const vad = opts.vad ?? true;
    if (vad) m.speech(true, T);
    m.final(opts.text ?? Q, T + 2000);
    if (vad) m.speech(false, T + 2100);
    m.detected('whisper', T + 2200);
    const d = drain(m, T + 2200, T + 4000);
    expect(d.filter((x) => x.kind === 'dispatch')).toHaveLength(1);
    if (opts.commit ?? true) m.answered(1, T + 4000);
    expect(drain(m, T + 4000, T + 20000).map((x) => x.kind)).toEqual(['close']);
    expect(m.snapshot().open).toBe(false);
}

/**
 * D2 (item B02, both 12-23 runs and n24a-vad): a short question is answered, then 13 more words after a 2.5 s pause. The second turn is
 * declined; the ear quotes those words but the report is worded like the first half and dropped as stale-mark. rescueLive() revives it.
 */
const HEAD = 'How would you shard Kafka consumers?';
const TAIL = 'Assume the ordering guarantee must survive rebalancing across regions.';

/** HEAD answered, then `tail` heard and declined at T+32000. */
function halves(m: Machine, tail = TAIL, head = HEAD): void {
    answered(m, { text: head });
    m.speech(true, T + 28000);
    m.final(tail, T + 30000);
    m.speech(false, T + 30100);
    m.detected('whisper', T + 32000, 'not-a-question', m.snapshot().id!, 1, 0);
}

describe('D2 rescueLive: the ear quotes a declined second half', () => {
    const ANCHOR = 'Assume the ordering guarantee must survive rebalancing across regions.';

    it('revives the declined turn even though its final ends with a period: one dispatch of its own finals', () => {
        const m = mk();
        halves(m);
        expect(m.rescueLive(T + 34000, ANCHOR, ANCHOR)).toMatchObject({ outcome: 'revived', finals: 1 });
        const d = drain(m, T + 34000, T + 50000).filter((x) => x.kind === 'dispatch');
        expect(d).toHaveLength(1);
        expect(d[0]).toMatchObject({ text: TAIL });
    });

    it('a declined turn already closed as not-a-question is reopened', () => {
        const m = mk();
        halves(m);
        drain(m, T + 32000, T + 45000);
        expect(m.snapshot().open).toBe(false);
        expect(m.rescueLive(T + 46000, ANCHOR, ANCHOR)).toMatchObject({ outcome: 'revived' });
    });

    it('rescue off: nothing', () => {
        const m = mk(false);
        halves(m);
        expect(m.rescueLive(T + 34000, ANCHOR, ANCHOR)).toBeUndefined();
    });

    it('the verdict + 20.0 s still revives, + 20.001 s does not', () => {
        const a = mk();
        halves(a);
        expect(a.rescueLive(T + 52000, ANCHOR, ANCHOR)).toMatchObject({ outcome: 'revived' });
        const b = mk();
        halves(b);
        expect(b.rescueLive(T + 52001, ANCHOR, ANCHOR)).toBeUndefined();
    });

    it('fewer than 3 topic words in the anchor: nothing', () => {
        const m = mk();
        halves(m);
        expect(m.rescueLive(T + 34000, 'ordering guarantee', 'ordering guarantee')).toBeUndefined();
    });

    it.each([
        ['3 of 5 in the turn (60 %)', 'ordering guarantee survive quorum ledger', true],
        ['2 of 4 in the turn (50 %)', 'ordering guarantee quorum ledger', false],
    ])('%s', (_n, anchor, revives) => {
        const m = mk();
        halves(m);
        expect(m.rescueLive(T + 34000, anchor, anchor) !== undefined).toBe(revives);
    });

    it.each([
        ['3 of 6 in the answered question (half)', 'shard Kafka consumers ordering guarantee survive', false],
        ['2 of 6 in the answered question', 'shard Kafka ordering guarantee survive rebalancing', true],
    ])('%s', (_n, anchor, revives) => {
        const m = mk();
        halves(m, 'Shard Kafka consumers while the ordering guarantee must survive rebalancing.');
        expect(m.rescueLive(T + 34000, anchor, anchor) !== undefined).toBe(revives);
    });

    it('the ear re-announcing the answered question, with a scenario sentence in front: stays dropped', () => {
        const m = mk();
        halves(m);
        expect(m.rescueLive(T + 34000, 'Imagine heavy traffic. How would you shard Kafka consumers?', 'Imagine heavy traffic. How would you shard Kafka consumers?')).toBeUndefined();
    });

    it('a statement after a question that the ear does not quote: stays dropped', () => {
        const m = mk();
        halves(m, 'Take your time.');
        expect(m.rescueLive(T + 34000, HEAD, HEAD)).toBeUndefined();
    });

    it('a newer open turn with finals blocks the reopening of an older declined one', () => {
        const m = mk();
        halves(m);
        drain(m, T + 32000, T + 45000);
        m.final('Something else entirely now', T + 46000);
        expect(m.rescueLive(T + 47000, ANCHOR, ANCHOR)).toBeUndefined();
    });

    it('no declined turn: nothing', () => {
        const m = mk();
        answered(m, { text: HEAD });
        expect(m.rescueLive(T + 24000, ANCHOR, ANCHOR)).toBeUndefined();
    });

    it('the answered question is remembered when the answer is committed after the turn closed (answer queue)', () => {
        const m = mk();
        answered(m, { commit: false, text: HEAD });
        m.answered(1, T + 21000);
        m.speech(true, T + 28000);
        m.final('Shard Kafka consumers, the ordering must survive.', T + 30000);
        m.speech(false, T + 30100);
        m.detected('whisper', T + 32000, 'not-a-question', m.snapshot().id!, 1, 0);
        expect(m.rescueLive(T + 34000, 'shard Kafka consumers ordering', 'shard Kafka consumers ordering')).toBeUndefined();
    });

    // Two answered texts are checked, each covering a case the other misses.
    it('an answer still in the queue (dispatched, not committed) counts as the answered question', () => {
        const n = mk();
        answered(n, { commit: false, text: HEAD });
        n.speech(true, T + 28000);
        n.final('Shard Kafka consumers, the ordering must survive.', T + 30000);
        n.speech(false, T + 30100);
        n.detected('whisper', T + 32000, 'not-a-question', n.snapshot().id!, 1, 0);
        expect(n.rescueLive(T + 34000, 'shard Kafka consumers ordering', 'shard Kafka consumers ordering')).toBeUndefined();
    });

    it('a later dispatch that main dropped does not hide the committed answer', () => {
        const m = mk();
        answered(m, { text: HEAD });
        m.final('Tell me when you are ready to continue.', T + 22000);
        m.detected('whisper', T + 22100);
        drain(m, T + 22100, T + 40000);   // dispatched, never committed
        m.speech(true, T + 48000);
        m.final('Shard Kafka consumers, the ordering must survive.', T + 50000);
        m.speech(false, T + 50100);
        m.detected('whisper', T + 52000, 'not-a-question', m.snapshot().id!, 1, 0);
        expect(m.rescueLive(T + 54000, 'shard Kafka consumers ordering', 'shard Kafka consumers ordering')).toBeUndefined();
    });
});
