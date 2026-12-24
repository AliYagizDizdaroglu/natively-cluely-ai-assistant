import { describe, it, expect } from 'vitest';
import { createInterviewerTurn, readsFinished, DEFAULT_TURN_CONSTANTS, type TurnDecision, type InterviewerTurn } from './interviewerTurn';

// Version 2: the spotter marks a turn by id (design v2 section 1, "Mark"). Revive, seal and rescue on, as main.ts.
const mk = (revive = true) => createInterviewerTurn(DEFAULT_TURN_CONSTANTS, readsFinished, { revive, seal: true, rescue: true });
const Q = 'How would you scale that service';      // no terminator: does not read finished, never seals
const COMPLETE = 'How would you scale that service?';

/** Runs the machine's own timers from `from` to `until`; returns every non-idle/hold decision. */
function drain(turn: InterviewerTurn, from: number, until: number): { at: number; d: TurnDecision }[] {
    const out: { at: number; d: TurnDecision }[] = [];
    let clock = from;
    for (let guard = 0; guard < 50; guard++) {
        let d = turn.tick(clock);
        while (d.kind !== 'idle' && d.kind !== 'hold') { out.push({ at: clock, d }); d = turn.tick(clock); }
        const next = turn.nextTimerAt(clock);
        if (next === null || next > until) break;
        clock = next;
    }
    return out;
}

/** Voice 0..1000 with one final at 1000. */
function spoken(text = COMPLETE, turn = mk()) {
    turn.speech(true, 0);
    turn.final(text, 1000);
    turn.speech(false, 1000);
    return { turn, id: turn.snapshot().id! };
}

/** spoken(), classified at the gate and declined at 2600. */
function declined(text = COMPLETE, turn = mk()) {
    const s = spoken(text, turn);
    expect(s.turn.tick(2200)).toMatchObject({ kind: 'classify', turn: s.id });
    s.turn.detected('whisper', 2600, 'not-a-question', s.id, 1, 0);
    return s;
}

const kinds = (out: { d: TurnDecision }[]) => out.map((o) => o.d.kind);

describe('markSpotted', () => {
    it('1: marked before the text rule verdict: no classify, dispatch at the normal gate', () => {
        const { turn, id } = spoken();
        expect(turn.markSpotted(id, 1500)).toBe('marked');
        expect(turn.snapshot()).toMatchObject({ detected: true, live: 0 });
        const out = drain(turn, 1500, 30_000);
        expect(out[0]).toMatchObject({ at: 2200, d: { kind: 'dispatch', text: COMPLETE, fromLive: false } });
        expect(kinds(out)).not.toContain('classify');
    });

    it('2: marked after a "no": the parked turn dispatches at the next tick with its finals', () => {
        const { turn, id } = declined();
        expect(turn.markSpotted(id, 3000)).toBe('marked');
        expect(turn.tick(3000)).toMatchObject({ kind: 'dispatch', text: COMPLETE });
    });

    it('3: a "no" asked for before the mark and arriving after it leaves the turn marked', () => {
        const { turn, id } = spoken();
        expect(turn.tick(2200)).toMatchObject({ kind: 'classify' });
        expect(turn.markSpotted(id, 2300)).toBe('marked');
        turn.detected('whisper', 2600, 'not-a-question', id, 1, 0);
        expect(turn.snapshot().detected).toBe(true);
        expect(drain(turn, 2600, 30_000)[0].d).toMatchObject({ kind: 'dispatch', text: COMPLETE });
    });

    it('4: a 3-word question with one long word, after a "no": a plain positive steps aside, the mark dispatches it', () => {
        const short = 'Why use Kafka?';
        const plain = declined(short);
        expect(plain.turn.detected('whisper', 3000, undefined, undefined, undefined, undefined, short))
            .toEqual({ outcome: 'stepped-aside', turn: plain.id });
        const { turn, id } = declined(short);
        expect(turn.markSpotted(id, 3000)).toBe('marked');
        const out = drain(turn, 3000, 10_000);
        expect(out[0].d).toMatchObject({ kind: 'dispatch', text: short });
    });

    it('5a: a voice-only turn is marked and dispatches when the final comes', () => {
        const turn = mk();
        turn.speech(true, 0);
        turn.speech(false, 900);
        const id = turn.snapshot().id!;
        expect(turn.markSpotted(id, 1800)).toBe('marked');
        turn.final(COMPLETE, 2000);
        expect(drain(turn, 2000, 30_000)[0]).toMatchObject({ at: 2400, d: { kind: 'dispatch', text: COMPLETE } });
    });

    it('5b: with no final it closes nothing-heard as today', () => {
        const turn = mk();
        turn.speech(true, 0);
        turn.speech(false, 900);
        turn.markSpotted(turn.snapshot().id!, 1800);
        expect(drain(turn, 1800, 30_000)).toEqual([{ at: 9800, d: { kind: 'close', reason: 'nothing-heard' } }]);
    });

    it('6: voice back after the mark: no dispatch while speaking, the grown text goes out once', () => {
        const { turn, id } = spoken(Q);
        turn.markSpotted(id, 1500);
        turn.speech(true, 1600);
        expect(drain(turn, 1600, 5000)).toEqual([]);
        turn.final('and why?', 5000);
        turn.speech(false, 5000);
        const out = drain(turn, 5000, 60_000).filter((o) => o.d.kind === 'dispatch' || o.d.kind === 'supersede');
        expect(out).toHaveLength(1);
        expect(out[0].d).toMatchObject({ kind: 'dispatch', text: `${Q} and why?` });
    });

    it('7: the turn grew after a "no": marked, the whole text goes out', () => {
        const { turn, id } = declined(Q);
        turn.final('under load?', 3000);
        expect(turn.markSpotted(id, 3100)).toBe('marked');
        expect(drain(turn, 3100, 30_000)[0].d).toMatchObject({ kind: 'dispatch', text: `${Q} under load?` });
    });

    /** The call returns `expected` and changes nothing: compared with the same machine without it. */
    function inert(build: () => { turn: InterviewerTurn; id: number }, at: number, expected: 'dispatched' | 'gone') {
        const a = build();
        const b = build();
        expect(a.turn.markSpotted(a.id, at)).toBe(expected);
        expect(a.turn.snapshot()).toEqual(b.turn.snapshot());
        expect(a.turn.nextTimerAt(at)).toBe(b.turn.nextTimerAt(at));
        expect(drain(a.turn, at, 60_000)).toEqual(drain(b.turn, at, 60_000));
        expect(a.turn.snapshot()).toEqual(b.turn.snapshot());
    }

    const dispatchedTurn = (text: string) => {
        const s = spoken(text);
        s.turn.detected('whisper', 1500, 'question');
        expect(drain(s.turn, 1500, 6000)[0].d.kind).toBe('dispatch');
        return s;
    };

    it('8: answered and still open = dispatched', () => {
        inert(() => { const s = dispatchedTurn(Q); s.turn.answered(s.id, 5000); return s; }, 6000, 'dispatched');
    });

    it('8: sealed = dispatched', () => {
        inert(() => dispatchedTurn(COMPLETE), 6000, 'dispatched');
    });

    it('8: dispatched with pending words = dispatched, and the supersede is unchanged', () => {
        inert(() => { const s = dispatchedTurn(Q); s.turn.final('and why', 6000); return s; }, 6100, 'dispatched');
    });

    it('8: replaced by a newer turn = gone', () => {
        inert(() => {
            const s = dispatchedTurn(COMPLETE);
            s.turn.final('And what about the cost', 8000);
            expect(s.turn.snapshot().id).not.toBe(s.id);
            return s;
        }, 8100, 'gone');
    });

    it('8: closed = gone, and no turn is opened', () => {
        inert(() => { const s = dispatchedTurn(COMPLETE); drain(s.turn, 6000, 60_000); expect(s.turn.snapshot().open).toBe(false); return s; }, 20_000, 'gone');
    });

    it('8: another id than the open turn = gone', () => {
        inert(() => { const s = spoken(); return { turn: s.turn, id: s.id + 7 }; }, 1500, 'gone');
    });

    it('8: about to close (candidate spoke) = gone', () => {
        inert(() => { const s = spoken(); s.turn.candidateSpoke(1400); return s; }, 1500, 'gone');
    });

    it('8: revive off, after a "no" = gone', () => {
        inert(() => declined(COMPLETE, mk(false)), 2700, 'gone');
    });

    it('8: a parked turn whose window ran out, not yet ticked = gone', () => {
        // declined at 2600, so tick() closes it from 10_600 on
        inert(() => declined(), 10_600, 'gone');
        const early = declined();
        expect(early.turn.markSpotted(early.id, 10_599)).toBe('marked');
    });

    it('8: a parked turn past its window but with the voice on is not closed by tick, so it is marked', () => {
        const { turn, id } = declined();
        turn.speech(true, 3000);
        expect(turn.markSpotted(id, 20_000)).toBe('marked');
    });

    it('9: marked twice: already, detectedAt stays, one dispatch', () => {
        const { turn, id } = spoken();
        expect(turn.markSpotted(id, 1500)).toBe('marked');
        expect(turn.markSpotted(id, 1600)).toBe('already');
        expect(drain(turn, 1600, 60_000).filter((o) => o.d.kind === 'dispatch')).toHaveLength(1);

        const voice = mk();
        voice.speech(true, 0);
        voice.speech(false, 900);
        const v = voice.snapshot().id!;
        voice.markSpotted(v, 1000);
        expect(voice.markSpotted(v, 5000)).toBe('already');
        expect(voice.tick(9000)).toEqual({ kind: 'close', reason: 'nothing-heard' });   // the 8 s fail-safe runs from the first mark
    });

    it('10: a stored stale positive plus a mark: one dispatch', () => {
        const { turn, id } = spoken();
        expect(turn.rescue(1200, 'How would you scale that other service')).toMatchObject({ outcome: 'stored' });
        expect(turn.markSpotted(id, 1500)).toBe('marked');
        expect(drain(turn, 1500, 60_000).filter((o) => o.d.kind === 'dispatch')).toHaveLength(1);
    });

    it('no turn open = gone, nothing opened', () => {
        const turn = mk();
        expect(turn.markSpotted(1, 0)).toBe('gone');
        expect(turn.snapshot().open).toBe(false);
    });
});
