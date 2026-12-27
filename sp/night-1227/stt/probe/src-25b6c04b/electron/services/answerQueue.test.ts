import { describe, it, expect } from 'vitest';
import { createAnswerQueue, type AnswerEnd } from './answerQueue';

/** bundle-2 R22-R24 + Amendment A (QB1 stall, QB2 outstanding count, QB3 fresh queued supersede, QI3 typed hold). Pure: a fake clock and fake timers. */
function rig(opts: { stallMs?: number; typedHoldMaxMs?: number; startStallMs?: number } = {}) {
    let t = 0;
    const timers: { at: number; fn: () => void; id: number; live: boolean }[] = [];
    let nextId = 1;
    const logs: string[] = [];
    const aborted: number[] = [];
    const q = createAnswerQueue({
        now: () => t,
        setTimer: (fn, ms) => { const h = { at: t + ms, fn, id: nextId++, live: true }; timers.push(h); return h; },
        clearTimer: (h) => { (h as { live: boolean }).live = false; },
        log: (l) => logs.push(l),
        stallMs: opts.stallMs ?? 10_000,
        startStallMs: opts.startStallMs ?? 35_000,
        onNoFirstToken: (turnId) => { aborted.push(turnId); },
        typedHoldMaxMs: opts.typedHoldMaxMs ?? 60_000,
    });
    /** Advance the fake clock to `to`, firing due timers in order. */
    const advance = (to: number) => {
        for (;;) {
            const due = timers.filter((x) => x.live && x.at <= to).sort((a, b) => a.at - b.at || a.id - b.id)[0];
            if (!due) break;
            due.live = false; t = due.at; due.fn();
        }
        t = to;
    };
    const ran: string[] = [];
    const starter = (name: string) => () => { ran.push(name); };
    return { q, logs, ran, aborted, starter, advance, now: () => t, set: (v: number) => { t = v; } };
}

describe('Q1 order: a sealed turn waits for the in-flight answer and never aborts it', () => {
    it.each<AnswerEnd>(['completed', 'failed'])('turn 2 starts only after ended(1, %s)', (kind) => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        expect(r.ran).toEqual(['t1']);
        expect(r.logs).toContain('[Main] answer queue: wait turn=2 behind=1');
        r.set(4000);
        r.q.ended(1, kind);
        expect(r.ran).toEqual(['t1', 't2']);
        expect(r.logs).toContain('[Main] answer queue: start turn=2 waitedMs=4000');
        expect(r.q.snapshot()).toMatchObject({ inFlight: 2, queued: [] });
    });

    it('an idle queue starts at once and logs nothing', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        expect(r.ran).toEqual(['t1']);
        expect(r.logs).toEqual([]);
    });

    it('three waiting turns start in order, one per end', () => {
        const r = rig();
        [1, 2, 3, 4].forEach((n) => r.q.submit(n, r.starter(`t${n}`)));
        r.q.ended(1, 'completed'); r.q.ended(2, 'completed');
        expect(r.ran).toEqual(['t1', 't2', 't3']);
        r.q.ended(3, 'completed');
        expect(r.ran).toEqual(['t1', 't2', 't3', 't4']);
    });

    it('a start that ends synchronously (a cooldown exit) still releases the next turn', () => {
        const r = rig();
        r.q.submit(1, () => { r.ran.push('t1'); r.q.ended(1, 'failed'); });
        r.q.submit(2, r.starter('t2'));
        expect(r.ran).toEqual(['t1', 't2']);
    });

    it('a start that throws is logged and releases the queue', () => {
        const r = rig();
        r.q.submit(1, () => { throw new Error('boom'); });
        r.q.submit(2, r.starter('t2'));
        expect(r.ran).toEqual(['t2']);
        expect(r.logs.some((l) => l.includes('start failed turn=1') && l.includes('boom'))).toBe(true);
    });
});

describe('Q2 supersede of the in-flight turn (QB2: release by outstanding count, not by end kind)', () => {
    it('runs at once; the old generation\'s aborted end keeps the turn in flight; the replacement\'s end releases', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.supersede(1, { inPlace: r.starter('t1-replace'), fresh: r.starter('t1-fresh') });
        expect(r.ran).toEqual(['t1', 't1-replace']);
        r.q.submit(2, r.starter('t2'));
        r.q.ended(1, 'aborted');            // the old generation
        expect(r.ran).toEqual(['t1', 't1-replace']);
        r.q.ended(1, 'completed');          // the replacement
        expect(r.ran).toEqual(['t1', 't1-replace', 't2']);
    });

    it.each<AnswerEnd>(['completed', 'failed'])('Q2b/Q2c the OLD generation ends %s before the replacement: turn 2 still waits until the replacement\'s end', (oldKind) => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.supersede(1, { inPlace: r.starter('t1-replace'), fresh: r.starter('x') });
        r.q.submit(2, r.starter('t2'));
        r.q.ended(1, oldKind);              // not aborted: it finished its last tokens, or failed, before the replacement's generation started
        expect(r.ran).toEqual(['t1', 't1-replace']);
        r.q.ended(1, 'completed');
        expect(r.ran).toEqual(['t1', 't1-replace', 't2']);
    });

    it('two supersedes in flight need three ends', () => {
        const r = rig();
        r.q.submit(1, r.starter('a'));
        r.q.supersede(1, { inPlace: r.starter('b'), fresh: r.starter('x') });
        r.q.supersede(1, { inPlace: r.starter('c'), fresh: r.starter('x') });
        r.q.submit(2, r.starter('t2'));
        r.q.ended(1, 'aborted'); r.q.ended(1, 'aborted');
        expect(r.ran).not.toContain('t2');
        r.q.ended(1, 'completed');
        expect(r.ran).toContain('t2');
    });

    it('a supersede of a turn that already ended (unknown) is submitted as an in-place replacement', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.ended(1, 'completed');
        r.q.supersede(1, { inPlace: r.starter('t1-replace'), fresh: r.starter('x') });
        expect(r.ran).toEqual(['t1', 't1-replace']);
    });
});

describe('Q3 supersede of a QUEUED turn (QB3: a fresh commit, never an in-place replacement)', () => {
    it('replaces the entry\'s start: it runs exactly once, as the fresh start; the original and the in-place start never run', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2-original'));
        r.q.supersede(2, { inPlace: r.starter('t2-inplace'), fresh: r.starter('t2-merged-fresh') });
        expect(r.logs).toContain('[Main] answer queue: merged turn=2');
        r.q.ended(1, 'completed');
        expect(r.ran).toEqual(['t1', 't2-merged-fresh']);
        r.q.ended(2, 'completed');
        expect(r.ran).toEqual(['t1', 't2-merged-fresh']);
    });

    it('the replaced entry keeps its place and its drop callback', () => {
        const r = rig();
        const dropped: string[] = [];
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'), () => dropped.push('2'));
        r.q.submit(3, r.starter('t3'));
        r.q.supersede(2, { inPlace: r.starter('x'), fresh: r.starter('t2b') });
        r.q.clear('reset');
        expect(dropped).toEqual(['2']);
    });
});

describe('Q4 clear', () => {
    it('drops the queued entries (none ever starts), resets inFlight, logs each drop, runs the drop callbacks', () => {
        const r = rig();
        const dropped: number[] = [];
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'), () => dropped.push(2));
        r.q.submit(3, r.starter('t3'), () => dropped.push(3));
        const ids = r.q.clear('reset');
        expect(ids).toEqual([2, 3]);
        expect(dropped).toEqual([2, 3]);
        expect(r.logs).toContain('[Main] answer queue: dropped turn=2 reason=reset');
        expect(r.logs).toContain('[Main] answer queue: dropped turn=3 reason=reset');
        expect(r.q.snapshot()).toMatchObject({ inFlight: null, queued: [] });
        r.q.ended(1, 'aborted');
        expect(r.ran).toEqual(['t1']);
        r.q.submit(4, r.starter('t4'));
        expect(r.ran).toEqual(['t1', 't4']);
    });
});

describe('Q5 typed takeover and Q5b the typed hold (QI3)', () => {
    it('Q5 with no typed hold an aborted end with nothing pending releases the queue and the next turn starts', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        r.q.ended(1, 'aborted');
        expect(r.ran).toEqual(['t1', 't2']);
    });

    it('Q5b a typed question holds the queue: turn 2 starts only after the typed answer ends', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        const release = r.q.holdTyped();
        r.q.ended(1, 'aborted');            // the typed question aborted the hands-free answer
        expect(r.ran).toEqual(['t1']);
        expect(r.logs).toContain('[Main] answer queue: typed hold');
        release();
        expect(r.ran).toEqual(['t1', 't2']);
        expect(r.logs).toContain('[Main] answer queue: typed release');
    });

    it('a submit during a typed hold waits; releasing twice is harmless', () => {
        const r = rig();
        const release = r.q.holdTyped();
        r.q.submit(5, r.starter('t5'));
        expect(r.ran).toEqual([]);
        release(); release();
        expect(r.ran).toEqual(['t5']);
    });

    it('a typed hold that is never released expires (60 s, from the longest answer seen: 36.6 s) so a hung typed answer cannot hold the queue forever', () => {
        const r = rig();
        r.q.holdTyped();
        r.q.submit(5, r.starter('t5'));
        r.advance(59_999);
        expect(r.ran).toEqual([]);
        r.advance(60_000);
        expect(r.ran).toEqual(['t5']);
        expect(r.logs.some((l) => l.includes('typed hold expired'))).toBe(true);
    });

    it('no typed question and nothing waiting: the hold changes nothing for the next submit once released', () => {
        const r = rig();
        r.q.holdTyped()();
        r.q.submit(1, r.starter('t1'));
        expect(r.ran).toEqual(['t1']);
    });
});

describe('Q6 ignored ends', () => {
    it('an end for a turn neither in flight nor queued changes nothing', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        r.q.ended(9, 'completed');
        r.q.ended(2, 'completed');          // queued, not started
        expect(r.ran).toEqual(['t1']);
        expect(r.q.snapshot()).toMatchObject({ inFlight: 1, queued: [2] });
    });
});

describe('Q7 stream stall (QB1): after the first token, 10 s without a token releases the queue', () => {
    it('first token, then silence: at 10 s - 1 ms turn 2 still waits, at 10 s it starts, with the release logged', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        r.set(3000); r.q.token(1);
        r.advance(3000 + 9999);
        expect(r.ran).toEqual(['t1']);
        r.advance(3000 + 10_000);
        expect(r.ran).toEqual(['t1', 't2']);
        expect(r.logs).toContain('[Main] answer queue: release reason=stall turn=1 idleMs=10000');
        r.q.ended(1, 'aborted');            // the stalled stream finally dies when turn 2's generation aborts it: ignored
        expect(r.q.snapshot()).toMatchObject({ inFlight: 2 });
    });

    it('with nobody waiting the stall still frees the queue: the next submit starts at once', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.token(1);
        r.advance(10_000);
        expect(r.q.snapshot()).toMatchObject({ inFlight: null });
        r.q.submit(2, r.starter('t2'));
        expect(r.ran).toEqual(['t1', 't2']);
    });

    it('Q7c (review I1) no token ever: at startStallMs - 1 turn 2 waits; at startStallMs the answer is aborted and turn 2 starts', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        r.advance(34_999);
        expect(r.ran).toEqual(['t1']);
        expect(r.aborted).toEqual([]);
        r.advance(35_000);
        expect(r.ran).toEqual(['t1', 't2']);
        expect(r.aborted).toEqual([1]);
        expect(r.logs).toContain('[Main] answer queue: release reason=no-first-token turn=1 idleMs=35000');
        r.q.ended(1, 'aborted');   // the aborted answer's own end arrives after the release: ignored
        expect(r.q.snapshot()).toMatchObject({ inFlight: 2 });
    });

    it('Q7c calibration: a first token at 1 s disarms the no-first-token clock, and steady tokens are never released early', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        r.advance(1000); r.q.token(1);
        for (let s = 2; s <= 90; s++) { r.advance(s * 1000); r.q.token(1); }
        expect(r.ran).toEqual(['t1']);
        expect(r.aborted).toEqual([]);
        expect(r.logs.some((l) => l.includes('no-first-token'))).toBe(false);
    });

    it('Q7c a queued turn\'s clock starts when it STARTS, not when it was queued', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        r.advance(20_000); r.q.ended(1, 'completed');
        expect(r.ran).toEqual(['t1', 't2']);
        r.advance(20_000 + 34_999);
        expect(r.aborted).toEqual([]);
        r.advance(20_000 + 35_000);
        expect(r.aborted).toEqual([2]);
    });

    it('Q7c startStallMs 0 turns the no-first-token bound off; ended() cancels it', () => {
        const r = rig({ startStallMs: 0 });
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        r.advance(600_000);
        expect(r.ran).toEqual(['t1']);
        const r2 = rig();
        r2.q.submit(1, r2.starter('t1'));
        r2.q.ended(1, 'completed');
        r2.advance(600_000);
        expect(r2.aborted).toEqual([]);
    });

    it('Q7c stallMs 0 (post-token bound off) does not turn the no-first-token bound off', () => {
        const r = rig({ stallMs: 0 });
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        r.advance(35_000);
        expect(r.ran).toEqual(['t1', 't2']);
    });

    it('m1 a supersede of a stall-released turn: the old generation\'s late end does not release the merged answer', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.token(1);
        r.advance(10_000);                                   // stall release; generation 1 keeps running
        expect(r.q.snapshot()).toMatchObject({ inFlight: null });
        expect(r.q.supersede(1, { inPlace: r.starter('t1b'), fresh: r.starter('t1f') })).toBe('submitted');
        expect(r.ran).toEqual(['t1', 't1b']);                // idle queue: in place
        r.q.submit(2, r.starter('t2'));
        r.q.ended(1, 'aborted');                             // the OLD generation's end, caused by the replacement's start
        expect(r.ran).toEqual(['t1', 't1b']);                // turn 1's merged answer is still streaming
        r.q.ended(1, 'completed');                           // the replacement's own end
        expect(r.ran).toEqual(['t1', 't1b', 't2']);
    });

    it('m1 a supersede that cannot start at once (a typed hold) becomes a fresh commit, not an in-place rewrite', () => {
        const r = rig();
        const release = r.q.holdTyped();
        expect(r.q.supersede(5, { inPlace: r.starter('in'), fresh: r.starter('fresh') })).toBe('submitted');
        release();
        expect(r.ran).toEqual(['fresh']);
    });

    it('m1 a supersede behind another in-flight turn becomes a fresh commit too', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        expect(r.q.supersede(9, { inPlace: r.starter('in'), fresh: r.starter('fresh') })).toBe('submitted');
        r.q.ended(1, 'completed');
        expect(r.ran).toEqual(['t1', 'fresh']);
    });

    it('Q7b a stream with steady tokens for 60 s is never overtaken', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        for (let s = 1; s <= 60; s++) { r.advance(s * 1000); r.q.token(1); }
        expect(r.ran).toEqual(['t1']);
    });

    it('a token for another turn does not refresh the clock; ended() cancels it', () => {
        const r = rig();
        r.q.submit(1, r.starter('t1'));
        r.q.token(1);
        r.advance(9000); r.q.token(7);
        r.q.submit(2, r.starter('t2'));
        r.advance(10_000);
        expect(r.ran).toEqual(['t1', 't2']);
        const r2 = rig();
        r2.q.submit(1, r2.starter('t1'));
        r2.q.token(1);
        r2.q.ended(1, 'completed');
        r2.q.submit(2, r2.starter('t2'));
        r2.advance(60_000);
        expect(r2.logs.some((l) => l.includes('reason=stall'))).toBe(false);
    });

    it('stallMs 0 turns the stall bound off', () => {
        const r = rig({ stallMs: 0 });
        r.q.submit(1, r.starter('t1'));
        r.q.submit(2, r.starter('t2'));
        r.q.token(1);
        r.advance(600_000);
        expect(r.ran).toEqual(['t1']);
    });
});

describe('Version 2 (R4): a queued turn gives its place to a later one', () => {
    it('the entry takes the new turn id and start; both drop handlers stay; its own end releases it', () => {
        const r = rig();
        const dropped: number[] = [];
        r.q.submit(1, r.starter('a'));
        r.q.submit(2, r.starter('b'), () => dropped.push(2));
        r.q.submit(3, r.starter('c'));
        expect(r.q.replaceQueued(2, 4, r.starter('d'), () => dropped.push(4))).toBe(true);
        expect(r.q.snapshot().queued).toEqual([4, 3]);
        expect(dropped).toEqual([]);
        r.q.ended(1, 'completed');
        expect(r.ran).toEqual(['a', 'd']);
        r.q.ended(4, 'completed');
        expect(r.ran).toEqual(['a', 'd', 'c']);
    });
    it('dropped later, both questions are un-marked', () => {
        const r = rig();
        const dropped: number[] = [];
        r.q.submit(1, r.starter('a'));
        r.q.submit(2, r.starter('b'), () => dropped.push(2));
        r.q.replaceQueued(2, 3, r.starter('c'), () => dropped.push(3));
        r.q.clear('reset');
        expect(dropped).toEqual([2, 3]);
    });
    it('a turn already started, done or unknown: nothing changes', () => {
        const r = rig();
        r.q.submit(1, r.starter('a'));
        expect(r.q.replaceQueued(1, 2, r.starter('b'))).toBe(false);
        expect(r.q.replaceQueued(9, 2, r.starter('b'))).toBe(false);
        expect(r.q.snapshot()).toMatchObject({ inFlight: 1, queued: [] });
        expect(r.ran).toEqual(['a']);
    });
});
