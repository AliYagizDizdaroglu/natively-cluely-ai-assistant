import { describe, it, expect } from 'vitest';
import { createInterviewerTurn, ownQuestionCue, type TurnDecision } from './interviewerTurn';

/**
 * bundle-2 R10 (SPEC-bundle-2.md section 2.4): rescue(). A whisper positive that main dropped as `stale-mark` (it is worded like the
 * question just answered) revives the most recent DECLINED turn, when the verdict is <= 20 s old, the text shares >= 2 topic words with the
 * turn's finals, and the turn's last final is unterminated. Revive on: the parked turn. Revive off: the turn last closed not-a-question.
 */
const T = 1_000_000;
type Machine = ReturnType<typeof createInterviewerTurn>;
const mk = (o: { revive: boolean; rescue?: boolean }): Machine => createInterviewerTurn(undefined, undefined, { revive: o.revive, rescue: o.rescue ?? true });

// RH19-shaped: the question text ends in a comma (the STT lost the `?`), the classifier says no, the detector's positive is worded like the previous answer.
const FINALS = ['Suppose your model serving latency doubles', 'right after the cache invalidation, how would you debug it,'];
const STALE = 'How would you debug model serving latency after cache invalidation?';

function drain(m: Machine, from: number, until: number): { at: number; d: TurnDecision }[] {
    const out: { at: number; d: TurnDecision }[] = [];
    let clock = from;
    for (let guard = 0; guard < 60; guard++) {
        let d = m.tick(clock);
        while (d.kind !== 'idle' && d.kind !== 'hold') { out.push({ at: clock, d }); d = m.tick(clock); }
        const next = m.nextTimerAt(clock);
        if (next === null || next > until) break;
        clock = next;
    }
    return out;
}

/** The turn hears `finals`, the classifier says no at `verdictAt`. Returns the machine and the verdict time. */
function declined(m: Machine, finals: string[] = FINALS, verdictAt = T + 6000): number {
    m.speech(true, T);
    finals.forEach((f, i) => m.final(f, T + 1000 + i * 3000));
    m.speech(false, T + 1000 + (finals.length - 1) * 3000 + 200);
    const id = m.snapshot().id!;
    // the classify decision for this turn is asked once quiet; we answer it directly
    m.detected('whisper', verdictAt, 'not-a-question', id, finals.length, 0);
    m.tick(verdictAt);   // main ticks right after every verdict: revive off closes the turn not-a-question here, revive on parks it
    return verdictAt;
}

describe.each([['revive on', true], ['revive off', false]])('RS1 rescue, %s', (_n, revive) => {
    it('a stale whisper positive revives the declined turn: exactly one dispatch of the turn\'s OWN finals', () => {
        const m = mk({ revive });
        const v = declined(m);
        const out = m.rescue(v + 1500, STALE);
        expect(out).toMatchObject({ outcome: 'revived', finals: 2 });
        expect((out as any).shared).toBeGreaterThanOrEqual(2);
        const acts = drain(m, v + 1500, v + 15000).filter((o) => o.d.kind === 'dispatch' || o.d.kind === 'supersede');
        expect(acts).toHaveLength(1);
        expect(acts[0].d).toMatchObject({ kind: 'dispatch', text: FINALS.join(' '), finals: 2, fromLive: false });
        expect(acts[0].at - (v + 1500)).toBeLessThanOrEqual(3000 + 3000);   // the unfinished hold (gate + 2.5 s past the last stop) still applies
    });

    it('rescue off (the factory default): nothing happens, the turn is lost', () => {
        const m = mk({ revive, rescue: false });
        const v = declined(m);
        expect(m.rescue(v + 1500, STALE)).toBeUndefined();
        expect(drain(m, v + 1500, v + 30000).filter((o) => o.d.kind === 'dispatch')).toEqual([]);
    });
});

describe.each([['revive on', true], ['revive off', false]])('RS2 F3 statements, %s: no revive', (_n, revive) => {
    it('answered "Why that one?" + a declined statement with a re-emission (shared 0)', () => {
        const m = mk({ revive });
        const v = declined(m, ['Okay thanks for walking us through that,'], T + 3000);
        expect(m.rescue(v + 800, 'Why that one?')).toBeUndefined();
    });

    it('"Do you have any questions for us?" + a declined thank-you (shared 1)', () => {
        const m = mk({ revive });
        const v = declined(m, ['Thanks, that answers our questions,'], T + 3000);
        expect(m.rescue(v + 800, 'Do you have any questions for us?')).toBeUndefined();
    });
});

describe.each([['revive on', true], ['revive off', false]])('RS3 window, %s', (_n, revive) => {
    it('the verdict + 20.0 s still revives, + 20.001 s does not', () => {
        const a = mk({ revive });
        const v = declined(a);
        expect(a.rescue(v + 20_000, STALE)).toMatchObject({ outcome: 'revived' });
        const b = mk({ revive });
        const v2 = declined(b);
        expect(b.rescue(v2 + 20_001, STALE)).toBeUndefined();
    });
});

describe('RS4 rescue touches nothing it must not', () => {
    it('no declined turn at all: nothing happens, nothing opens', () => {
        const m = mk({ revive: true });
        expect(m.rescue(T, STALE)).toBeUndefined();
        expect(m.snapshot().open).toBe(false);
    });

    it('a dispatched turn: nothing happens', () => {
        const m = mk({ revive: true });
        m.speech(true, T);
        m.final('What is a pod?', T + 500);
        m.detected('whisper', T + 600);
        m.speech(false, T + 700);
        expect(m.tick(T + 1900).kind).toBe('dispatch');
        expect(m.rescue(T + 3000, 'What is a pod in kubernetes serving latency cache invalidation?')).toBeUndefined();
        expect(m.snapshot()).toMatchObject({ dispatched: true });
    });

    it('an undetected open turn (no verdict): nothing happens', () => {
        const m = mk({ revive: true });
        m.speech(true, T);
        m.final(FINALS[1], T + 500);
        expect(m.rescue(T + 1000, STALE)).toMatchObject({ outcome: 'stored' });
        expect(m.snapshot()).toMatchObject({ open: true, detected: false });
    });

    it('revive off: a newer open turn WITH finals blocks the rescue', () => {
        const m = mk({ revive: false });
        const v = declined(m);
        expect(m.snapshot().open).toBe(false);           // the declined turn closed not-a-question (declined() ticked)
        m.speech(true, v + 500);
        m.final('Next, how do you shard a database?', v + 2000);
        expect(m.rescue(v + 3000, STALE)).toMatchObject({ outcome: 'stored' });
        expect(m.snapshot()).toMatchObject({ open: true, finals: 1 });
    });

    it('revive off: a newer open turn WITHOUT finals is discarded and the rescue happens', () => {
        const m = mk({ revive: false });
        const v = declined(m);
        expect(m.snapshot().open).toBe(false);
        m.liveClaim('How would you debug model serving latency after cache invalidation?', v + 1000);   // a Live-only turn: no finals
        const before = m.snapshot().id;
        const out = m.rescue(v + 1500, STALE);
        expect(out).toMatchObject({ outcome: 'revived', finals: 2 });
        expect(m.snapshot()).toMatchObject({ open: true, finals: 2, live: 0, detected: true });
        expect(m.snapshot().id).not.toBe(before);
    });

    it('reset() forgets the declined turn', () => {
        const m = mk({ revive: false });
        const v = declined(m);
        expect(m.snapshot().open).toBe(false);
        m.reset();
        expect(m.rescue(v + 1000, STALE)).toBeUndefined();
    });
});

describe('RS5 where the rule stops (documented)', () => {
    const COMMENT = 'Right, so why model serving latency after cache invalidation is a topic we care about.';
    it('an on-topic declined comment that ends in "." shares 3+ topic words with the re-emission: no revive', () => {
        const m = mk({ revive: true });
        const v = declined(m, [COMMENT], T + 4000);
        expect(m.rescue(v + 1000, STALE)).toBeUndefined();
    });

    it('the same comment unpunctuated revives: the rule only checks the last final\'s terminator', () => {
        const m = mk({ revive: true });
        const v = declined(m, [COMMENT.replace(/\.$/, '')], T + 4000);
        expect(m.rescue(v + 1000, STALE)).toMatchObject({ outcome: 'revived' });
    });

    it('a trailing ! or a quoted "." also blocks', () => {
        for (const last of ['Great, why model serving latency after cache invalidation!', 'He said "why model serving latency after cache invalidation."']) {
            const m = mk({ revive: false });
            const v = declined(m, [last], T + 4000);
            expect(m.rescue(v + 1000, STALE), last).toBeUndefined();
        }
    });
});

/**
 * RS4: the stale-mark positive arrives BEFORE the not-a-question verdict (2026-11-23 smoke, RH19). rescue() remembers it on the open turn;
 * the verdict then applies the same gates against the turn's finals and revives instead of declining.
 */
describe('RS4 rescue, stale positive before the verdict (revive on)', () => {
    /** the turn hears `finals`; a stale positive arrives at `staleAt`; the classifier says no at `verdictAt`. Returns the machine, turn id and the verdict's outcome. */
    function early(finals: string[], staleAt: number, verdictAt: number, stale = STALE) {
        const m = mk({ revive: true });
        m.speech(true, T);
        finals.forEach((f, i) => m.final(f, T + 1000 + i * 3000));
        m.speech(false, T + 1000 + (finals.length - 1) * 3000 + 200);
        const id = m.snapshot().id!;
        const early = m.rescue(staleAt, stale);
        const out = m.detected('whisper', verdictAt, 'not-a-question', id, finals.length, 0);
        return { m, id, early, out };
    }

    it('the early positive itself changes nothing; the verdict then revives (not declines) and the turn dispatches its own finals once', () => {
        const { m, early: e, out } = early(FINALS, T + 3000, T + 7000);
        expect(e).toMatchObject({ outcome: 'stored' });
        expect(out).toMatchObject({ outcome: 'revived', finals: 2 });
        expect((out as any).shared).toBeGreaterThanOrEqual(2);
        const acts = drain(m, T + 7000, T + 25000).filter((o) => o.d.kind === 'dispatch' || o.d.kind === 'supersede');
        expect(acts.map((o) => o.d.kind)).toEqual(['dispatch']);
        expect(acts[0].d).toMatchObject({ text: FINALS.join(' '), finals: 2 });
    });

    it('a stale positive more than 20 s before the verdict: declines as today', () => {
        const { out } = early(FINALS, T + 3000, T + 3000 + 20_001);
        expect(out).toMatchObject({ outcome: 'declined' });
    });

    it('the last final ends with ".": declines', () => {
        const { out } = early(['Suppose your model serving latency doubles', 'right after the cache invalidation.'], T + 3000, T + 7000);
        expect(out).toMatchObject({ outcome: 'declined' });
    });

    it('fewer than 2 shared topic words: declines', () => {
        const { out } = early(FINALS, T + 3000, T + 7000, 'Why that one?');
        expect(out).toMatchObject({ outcome: 'declined' });
    });

    it("a stale positive recorded on turn N never reaches turn N+1's verdict, even inside the 20 s window", () => {
        const m = mk({ revive: true });
        m.speech(true, T);
        m.final(FINALS[0], T + 1000);
        m.speech(false, T + 1200);
        expect(m.rescue(T + 2000, STALE)).toMatchObject({ outcome: 'stored' });
        // turn N is judged a question, dispatches at ~T+4900 and closes at ~T+12900 (8 s continuation)
        m.detected('whisper', T + 2500, 'question', m.snapshot().id!, 1, 0);
        const all = drain(m, T + 2500, T + 13_000);
        const closed = all.map((o) => o.d.kind);
        expect(closed).toContain('dispatch');
        expect(m.snapshot().open).toBe(false);
        // turn N+1 hears the same finals; its verdict lands 17 s after N's stored positive (< 20 s): it must still decline
        const t2 = T + 13_500;
        m.speech(true, t2);
        FINALS.forEach((f, i) => m.final(f, t2 + i * 1500));
        m.speech(false, t2 + 3200);
        const id = m.snapshot().id!;
        expect(m.detected('whisper', T + 19_000, 'not-a-question', id, 2, 0)).toMatchObject({ outcome: 'declined' });
    });

    describe('a verdict dropped because the turn grew keeps the stored positive', () => {
        /** finals[0] heard, positive stored at T+2000, finals[1] joins (the old verdict, judged on 1 final, is dropped), then a re-classify says no at `reAt`. */
        function grown(reAt: number) {
            const m = mk({ revive: true });
            m.speech(true, T);
            m.final(FINALS[0], T + 1000);
            m.speech(false, T + 1200);
            const id = m.snapshot().id!;
            expect(m.rescue(T + 2000, STALE)).toMatchObject({ outcome: 'stored' });
            m.speech(true, T + 3000);
            m.final(FINALS[1], T + 4000);
            m.speech(false, T + 4200);
            expect(m.detected('whisper', T + 4500, 'not-a-question', id, 1, 0)).toBeUndefined();   // dropped: the turn grew
            return m.detected('whisper', reAt, 'not-a-question', id, 2, 0);
        }

        it('re-classify within 20 s of the positive: revived', () => {
            expect(grown(T + 8000)).toMatchObject({ outcome: 'revived', finals: 2 });
        });

        it('re-classify more than 20 s after the positive: declined', () => {
            expect(grown(T + 2000 + 20_001)).toMatchObject({ outcome: 'declined', finals: 2 });
        });
    });

    it('a stale positive on an already-declined turn still takes the backward path unchanged', () => {
        const m = mk({ revive: true });
        const v = declined(m);
        expect(m.rescue(v + 1500, STALE)).toMatchObject({ outcome: 'revived', finals: 2 });
    });
});

/**
 * R1/R2 (2026-11-24 review of the early rescue). R2: the turn's OWN words must read as a question (`ownQuestionCue`) on both paths.
 * R1: a stale positive is consumed by one applied verdict (a decline clears it) and a revive logs the positive's age.
 */
describe('ownQuestionCue (pure)', () => {
    it.each([
        'Is that right?', 'how would you debug it', 'So tell me about the cache,', 'Can you walk through it', 'Could you explain that,',
        'serverless or batch transform for a model called 2,000 times a day with a two second SLA,', 'Give me an example', 'WHY did you pick it',
        'Have you used Kafka', 'Walk me through the design,',
        'Should we keep the cache,', 'Shall we start,', 'Is there a case for it,', 'Are there limits,', 'Can we drop it,', 'Could we shard it,', 'Talk me through the design,',
        'Take me through the design,', 'Share how you did it,', 'Give an example of it,', 'Any thoughts on the cache,', 'Show an example,', 'Would you shard it', 'Compare the two,', 'Do you have a view', 'Is it faster,',
    ])('reads as a question: %s', (s) => expect(ownQuestionCue([{ text: s }])).toBe(true));

    it.each([
        'So say the real time endpoint and the batch transform both exist,',
        'Okay good, real time endpoint for latency and batch transform for the nightly stuff,',
        'We use a real time endpoint and batch transform today.',
        'However, the whole thing showed somewhat odd results,',   // how/who/what/or inside other words never match
        'Suppose your model serving latency doubles',
        '',
    ])('does not: %s', (s) => expect(ownQuestionCue([{ text: s }])).toBe(false));

    it('looks across all the finals joined', () => {
        expect(ownQuestionCue([{ text: 'So say the endpoint exists,' }, { text: 'when would you choose batch' }])).toBe(true);
    });
});

describe('rescue() stores are observable (finding 4)', () => {
    it('a positive stored on an open undetected turn returns a stored outcome (turn id, finals); the early positive still changes nothing else', () => {
        const m = mk({ revive: true });
        m.speech(true, T);
        m.final(FINALS[0], T + 1000);
        const id = m.snapshot().id!;
        expect(m.rescue(T + 2000, STALE)).toEqual({ outcome: 'stored', turn: id, finals: 1 });
        expect(m.snapshot()).toMatchObject({ open: true, detected: false });
    });
});

describe('R1/R2 early rescue gates (revive on)', () => {
    const PREV = 'When would you choose a real time endpoint over batch transform?';   // the previous answered question (the stale positive's text)
    const LEAD = 'So say the real time endpoint and the batch transform both exist,';
    const ACK = 'Okay good, real time endpoint for latency and batch transform for the nightly stuff,';

    function setup(finals: string[], staleAt: number, revive = true, stale = PREV) {
        const m = mk({ revive });
        m.speech(true, T);
        finals.forEach((f, i) => m.final(f, T + 1000 + i * 3000));
        m.speech(false, T + 1000 + (finals.length - 1) * 3000 + 200);
        const id = m.snapshot().id!;
        m.rescue(staleAt, stale);
        return { m, id };
    }

    it.each([['lead-in', LEAD], ['acknowledgement', ACK]])('R2 early path: a same-topic %s with no question cue is declined, not revived', (_n, text) => {
        const { m, id } = setup([text], T + 2000);
        expect(m.detected('whisper', T + 3500, 'not-a-question', id, 1, 0)).toMatchObject({ outcome: 'declined' });
    });

    it.each([['lead-in', LEAD], ['acknowledgement', ACK]])('R2 backward path: a same-topic %s with no question cue is not revived', (_n, text) => {
        const m = mk({ revive: true });
        const v = declined(m, [text], T + 3500);
        expect(m.rescue(v + 1500, PREV)).toBeUndefined();
    });

    it('R1a decline then continue: a positive the first verdict rejected is not reused by the second verdict', () => {
        const m = mk({ revive: true });
        m.speech(true, T);
        m.final('We use a real time endpoint and batch transform today.', T + 1000);   // terminated: gate fails
        m.speech(false, T + 1200);
        const id = m.snapshot().id!;
        m.rescue(T + 2000, PREV);
        expect(m.detected('whisper', T + 3000, 'not-a-question', id, 1, 0)).toMatchObject({ outcome: 'declined' });
        m.tick(T + 3000);
        m.speech(true, T + 4000);
        m.final('and how does the team feel about it,', T + 5000);   // rejoin: unterminated, has a cue, shares topic words with PREV
        m.speech(false, T + 5200);
        expect(m.detected('whisper', T + 7000, 'not-a-question', id, 2, 0)).toMatchObject({ outcome: 'declined', finals: 2 });
    });

    it('R1 the revived outcome carries the positive\'s age (verdict at - positive at)', () => {
        const { m, id } = setup(FINALS, T + 3000, true, STALE);
        expect(m.detected('whisper', T + 7000, 'not-a-question', id, 2, 0)).toMatchObject({ outcome: 'revived', ageMs: 4000 });
    });

    it('R1b revive off, rescue on, early shape: declined and closed not-a-question (documents the gap)', () => {
        const { m, id } = setup(FINALS, T + 3000, false, STALE);
        m.detected('whisper', T + 7000, 'not-a-question', id, 2, 0);
        const acts = drain(m, T + 7000, T + 30_000);
        expect(acts.map((o) => o.d.kind)).toEqual(['close']);
        expect(acts[0].d).toMatchObject({ reason: 'not-a-question' });
        expect(acts.some((o) => o.d.kind === 'dispatch')).toBe(false);
    });

    it('R1c boundary: the verdict exactly 20 000 ms after the positive revives; 20 001 does not', () => {
        for (const [gap, want] of [[20_000, 'revived'], [20_001, 'declined']] as const) {
            const { m, id } = setup(FINALS, T + 3000, true, STALE);
            expect(m.detected('whisper', T + 3000 + gap, 'not-a-question', id, 2, 0), String(gap)).toMatchObject({ outcome: want });
        }
    });

    it('R1d the candidate speaks after an early positive: nothing revives, nothing leaks to the next turn', () => {
        const { m, id } = setup(FINALS, T + 3000, true, STALE);
        m.candidateSpoke(T + 4000);
        expect(m.tick(T + 4000)).toMatchObject({ kind: 'close', reason: 'candidate' });
        expect(m.detected('whisper', T + 5000, 'not-a-question', id, 2, 0)).toBeUndefined();   // verdict for the closed turn: ignored (R20)
        const t2 = T + 6000;
        m.speech(true, t2);
        FINALS.forEach((f, i) => m.final(f, t2 + i * 1500));
        m.speech(false, t2 + 3200);
        expect(m.detected('whisper', T + 12_000, 'not-a-question', m.snapshot().id!, 2, 0)).toMatchObject({ outcome: 'declined' });
    });

    it('R2e a lead-in followed by its real question: exactly one answer, and it comes after the question', () => {
        const Q = 'when would you choose one over the other?';
        const { m, id } = setup([LEAD], T + 2000);
        expect(m.detected('whisper', T + 3500, 'not-a-question', id, 1, 0)).toMatchObject({ outcome: 'declined' });
        m.tick(T + 3500);
        m.speech(true, T + 6000);
        m.final(Q, T + 7500);
        m.speech(false, T + 7700);
        m.detected('whisper', T + 8500, 'question', id, 2, 0);
        const acts = drain(m, T + 3600, T + 30_000).filter((o) => o.d.kind === 'dispatch' || o.d.kind === 'supersede');
        expect(acts).toHaveLength(1);
        expect(acts[0].at).toBeGreaterThanOrEqual(T + 7700);
        expect((acts[0].d as any).text).toContain(Q);
    });
});
