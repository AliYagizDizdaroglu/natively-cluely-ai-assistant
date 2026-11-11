import { describe, it, expect } from 'vitest';
import { createInterviewerTurn, completeQuestion, type TurnDecision } from './interviewerTurn';

/**
 * bundle-2 (SPEC-bundle-2.md section 1.6): a dispatched COMPLETE question seals its turn. New evidence on a sealed
 * turn starts a fresh turn; a head that is not a complete question merges and supersedes in place as before.
 * The factory default stays OFF (opts.seal absent = today's machine), so the older interviewerTurn*.test.ts keep their meaning.
 */
const T = 1_000_000;
type Machine = ReturnType<typeof createInterviewerTurn>;
const sealed = (): Machine => createInterviewerTurn(undefined, undefined, { seal: true });

/** Runs the machine's own timers up to `until` and returns every non-idle/hold decision. */
function drain(m: Machine, from: number, until: number): { at: number; d: TurnDecision }[] {
    const out: { at: number; d: TurnDecision }[] = [];
    let clock = from;
    for (let guard = 0; guard < 60; guard++) {
        let d = m.tick(clock);
        while (d.kind !== 'idle' && d.kind !== 'hold') { if (d.kind !== 'close') out.push({ at: clock, d }); d = m.tick(clock); }
        const next = m.nextTimerAt(clock);
        if (next === null || next > until) break;
        clock = next;
    }
    return out;
}

/** "What is a pod?" heard, detected and dispatched at T+1900 (VAD off at T+700). */
function podDispatched(m: Machine): number {
    m.speech(true, T);
    m.final('What is a pod?', T + 500);
    m.detected('whisper', T + 600);
    m.speech(false, T + 700);
    const d = m.tick(T + 1900);
    expect(d).toMatchObject({ kind: 'dispatch', text: 'What is a pod?' });
    return m.snapshot().id!;
}

describe('CQ1 completeQuestion', () => {
    it.each([
        ['What is a pod?', true],
        ['What is a pod?"', true],
        ['What is a pod?)', true],
        ['Could you explain it (the pod)?', true],
        ['Tell me about a pod. How does it scale?', true],
        ['What is a pod. And a node.', false],          // no final ?
        ['Is it?', false],                              // 2 words: fails readsFinished
        ['Is that so?', false],                         // 3 words: fails readsFinished
        ['What is a pod,', false],                      // trailing comma
        ['What is a pod and?', false],                  // trailing connective
        ['What do you think about pods? Let me finish.', false], // a ? mid-text, final .
        ['', false],
    ])('%j -> %s', (text, want) => expect(completeQuestion(text)).toBe(want));
});

describe('B1 seal', () => {
    it('S1 a complete head seals: the next utterance 2.5 s later is a fresh turn with its own dispatch, no supersede', () => {
        const m = sealed();
        const first = podDispatched(m);
        m.speech(true, T + 4000);
        m.speech(false, T + 5500);
        m.final('and how does it differ from a deployment?', T + 5600);
        m.detected('whisper', T + 5700);
        const snap = m.snapshot();
        expect(snap).toMatchObject({ open: true, finals: 1, dispatched: false });
        expect(snap.id).not.toBe(first);
        const out = drain(m, T + 5700, T + 20000);
        expect(out.map((o) => o.d.kind)).toEqual(['dispatch']);
        expect((out[0].d as any).text).toBe('and how does it differ from a deployment?');
    });

    it('S1 control: with the factory default (seal off) the same input is today\'s supersede with both parts', () => {
        const m = createInterviewerTurn();
        podDispatched(m);
        m.speech(true, T + 4000);
        m.speech(false, T + 5500);
        m.final('and how does it differ from a deployment?', T + 5600);
        const out = drain(m, T + 5600, T + 20000);
        expect(out.map((o) => o.d.kind)).toEqual(['supersede']);
        expect((out[0].d as any).text).toBe('What is a pod? and how does it differ from a deployment?');
    });

    it('the dispatch decision says it sealed (the seam logs it); an incomplete head does not', () => {
        const m = sealed();
        m.speech(true, T);
        m.final('What is a pod?', T + 500);
        m.detected('whisper', T + 600);
        m.speech(false, T + 700);
        expect(m.tick(T + 1900)).toMatchObject({ kind: 'dispatch', sealed: true });
        const lead = sealed();
        lead.speech(true, T);
        lead.final("Let's do a design question.", T + 500);
        lead.detected('whisper', T + 600);
        lead.speech(false, T + 700);
        const d = drain(lead, T + 700, T + 6000);
        expect(d[0].d.kind).toBe('dispatch');
        expect((d[0].d as any).sealed).toBeUndefined();
    });

    it('S2 an incomplete head (a lead-in dispatched by the unfinished hold) merges: the body 2.5 s later supersedes with both', () => {
        const m = sealed();
        m.speech(true, T);
        m.final("Let's do a design question.", T + 500);
        m.detected('whisper', T + 600);
        m.speech(false, T + 700);
        const head = drain(m, T + 700, T + 5000);
        expect(head).toHaveLength(1);
        const dispatchAt = head[0].at;          // lastSpeech + gate + unfinished hold = T + 4400
        expect(dispatchAt).toBe(T + 4400);
        m.speech(true, dispatchAt + 2000);
        m.speech(false, dispatchAt + 3500);
        m.final('How would you design a URL shortener?', dispatchAt + 3600);
        const out = drain(m, dispatchAt + 3600, dispatchAt + 20000);
        expect(out.map((o) => o.d.kind)).toEqual(['supersede']);
        expect(out[0].d).toMatchObject({ text: "Let's do a design question. How would you design a URL shortener?", replaces: "Let's do a design question." });
        expect((out[0].d as any).sealed).toBe(true);   // the joined text IS a complete question: sealed at the supersede
    });

    it('S3 an incomplete head merges after its answer showed: the body 6 s later is still a supersede, replaced in place', () => {
        const m = sealed();
        m.speech(true, T);
        m.final("Let's do a design question.", T + 500);
        m.detected('whisper', T + 600);
        m.speech(false, T + 700);
        const head = drain(m, T + 700, T + 5000);
        m.answered(m.snapshot().id!, head[0].at);   // the answer is on screen
        m.speech(true, head[0].at + 5000);
        m.speech(false, head[0].at + 6500);
        m.final('How would you design a URL shortener?', head[0].at + 6600);
        const out = drain(m, head[0].at + 6600, head[0].at + 30000);
        expect(out.map((o) => o.d.kind)).toEqual(['supersede']);
    });

    it('a supersede whose joined text is NOT a complete question does not seal: a later final merges again', () => {
        const m = sealed();
        m.speech(true, T);
        m.final("Let's do a design question.", T + 500);
        m.detected('whisper', T + 600);
        m.speech(false, T + 700);
        const head = drain(m, T + 700, T + 5000)[0].at;
        m.final('Some more context about the team.', head + 2000);
        const sup = drain(m, head + 2000, head + 6000);
        expect(sup.map((o) => o.d.kind)).toEqual(['supersede']);
        expect((sup[0].d as any).sealed).toBeUndefined();
        const at2 = sup[0].at;
        m.final('How would you design a URL shortener?', at2 + 2000);
        const sup2 = drain(m, at2 + 2000, at2 + 6000);
        expect(sup2.map((o) => o.d.kind)).toEqual(['supersede']);
        expect((sup2[0].d as any).sealed).toBe(true);
    });

    it('S7 the probe pair: two complete questions 8.1 s apart give two dispatches and 0 supersedes', () => {
        const m = sealed();
        const seen: string[] = [];
        m.speech(true, T);
        m.final('What is a pod?', T + 500);
        m.detected('whisper', T + 600);
        m.speech(false, T + 700);
        seen.push(...drain(m, T + 700, T + 1900).map((o) => o.d.kind));
        const second = T + 700 + 8100;
        m.speech(true, second - 2000);
        m.speech(false, second);
        m.final('What is a deployment?', second + 100);
        m.detected('whisper', second + 200);
        seen.push(...drain(m, second + 200, second + 20000).filter((o) => o.d.kind !== 'close').map((o) => o.d.kind));
        expect(seen).toEqual(['dispatch', 'dispatch']);
    });

    describe('S5 the tail of a sealed head', () => {
        it('a late final whose interim began before the dispatch, with no voice-on after it, is absorbed (documented loss: its words are in no dispatch)', () => {
            const m = sealed();
            podDispatched(m);
            expect(m.final('about deployments', T + 2300, { onsetAt: T + 1500, textSinceAt: T + 1500 })).toBe('absorbed');
            expect(m.snapshot().open).toBe(false);
            expect(drain(m, T + 2300, T + 30000).filter((o) => o.d.kind === 'dispatch' || o.d.kind === 'supersede')).toEqual([]);
        });

        it('with a voice-on after the dispatch it opens a fresh turn (G8)', () => {
            const m = sealed();
            const first = podDispatched(m);
            m.speech(true, T + 2100);
            m.speech(false, T + 3000);
            expect(m.final('and a replica set?', T + 3100, { onsetAt: T + 1500, textSinceAt: T + 1500 })).toBe('joined');
            expect(m.snapshot()).toMatchObject({ open: true, finals: 1, dispatched: false });
            expect(m.snapshot().id).not.toBe(first);
        });

        it('S5b the absorb keys on the seal, not on answered(): a sealed head still waiting in the answer queue absorbs its tail', () => {
            const m = sealed();
            podDispatched(m);   // main has NOT called answered() (the head waits behind the previous answer)
            expect(m.final('about deployments', T + 2300, { onsetAt: T + 1500, textSinceAt: T + 1500 })).toBe('absorbed');
        });

        it('a final with no provenance (no interim) never absorbs: it is a fresh turn', () => {
            const m = sealed();
            podDispatched(m);
            expect(m.final('Why is it called a pod?', T + 6000)).toBe('joined');
            expect(m.snapshot()).toMatchObject({ open: true, finals: 1, dispatched: false });
        });
    });

    describe('S6 a Live claim on a sealed turn', () => {
        it('a claim that sameAnchors the sealed text is a re-announcement and opens nothing', () => {
            const m = sealed();
            const first = podDispatched(m);
            m.liveClaim('What is a pod?', T + 3000);
            m.liveClaim('what is a pod', T + 3100);
            expect(m.snapshot()).toMatchObject({ open: true, id: first, finals: 1, live: 0 });
        });

        it('a different claim opens a fresh turn carrying it', () => {
            const m = sealed();
            const first = podDispatched(m);
            m.liveClaim('How does a deployment differ from a replica set?', T + 3000);
            const s = m.snapshot();
            expect(s).toMatchObject({ open: true, finals: 0, live: 1, dispatched: false });
            expect(s.id).not.toBe(first);
        });
    });

    describe('S6b a fresh whisper positive on a sealed turn', () => {
        it('new text opens a fresh, detected turn', () => {
            const m = sealed();
            const first = podDispatched(m);
            m.detected('whisper', T + 4000, undefined, undefined, undefined, undefined, 'How does a deployment differ from a replica set?');
            const s = m.snapshot();
            expect(s).toMatchObject({ open: true, detected: true, dispatched: false });
            expect(s.id).not.toBe(first);
        });

        it('text that sameAnchors the sealed text opens nothing', () => {
            const m = sealed();
            const first = podDispatched(m);
            m.detected('whisper', T + 4000, undefined, undefined, undefined, undefined, 'What is a pod?');
            expect(m.snapshot()).toMatchObject({ open: true, id: first, dispatched: true });
        });
    });

    it('a voice that is on when the fresh turn opens stays on: the fresh turn does not dispatch mid-question', () => {
        const m = sealed();
        podDispatched(m);
        m.speech(true, T + 4000);
        m.final('and how does it differ from a deployment', T + 6000);   // the voice is still on
        m.detected('whisper', T + 6100);
        expect(m.snapshot()).toMatchObject({ dispatched: false, speaking: true });
        expect(drain(m, T + 6100, T + 9000).filter((o) => o.d.kind === 'dispatch')).toEqual([]);   // still speaking: held
        m.speech(false, T + 9100);
        m.final('?', T + 9150);
        const out = drain(m, T + 9150, T + 20000).filter((o) => o.d.kind === 'dispatch');
        expect(out).toHaveLength(1);
    });
});

/**
 * The four interviewerTurn.test.ts cases the seal flips (they keep passing unchanged under the factory default; these are their copies
 * with the seal outcome: the next complete question is its own turn, not a supersede of the answered one).
 */
describe('S1 copies of the four flipped cases', () => {
    const MESH = 'When would you reach for a service mesh in an ML serving stack?';
    const headAt = (m: Machine) => { m.speech(true, T); m.final(MESH, T + 3000); m.detected('whisper', T + 3400); m.speech(false, T + 3200); expect(m.tick(T + 4400).kind).toBe('dispatch'); };
    const kinds = (m: Machine, from: number, until: number) => drain(m, from, until).map((o) => o.d.kind);

    it('speech resuming 0.6 s after the dispatch with a second complete question: a fresh turn dispatches it, no supersede (was :336-345)', () => {
        const m = sealed(); headAt(m);
        m.speech(true, T + 5000); m.final('And when would you not?', T + 7000); m.detected('whisper', T + 7100); m.speech(false, T + 6500);
        const out = drain(m, T + 7000, T + 11000);
        expect(out.map((o) => o.d.kind)).toEqual(['dispatch']);
        expect((out[0].d as any).text).toBe('And when would you not?');
    });

    it('a VAD stuck on after the dispatch: the fresh turn goes out 8 s after its own last final, not as a supersede (was :347-361)', () => {
        const m = sealed();
        m.speech(true, T); m.final('What is a pod?', T + 500); m.detected('whisper', T + 600); m.speech(false, T + 700);
        expect(m.tick(T + 1900).kind).toBe('dispatch');
        m.speech(true, T + 2500); m.final('and how does it differ from a deployment?', T + 4000);   // the VAD stays on
        m.detected('whisper', T + 4200);
        expect(m.tick(T + 11999).kind).not.toBe('supersede');
        const out = drain(m, T + 4200, T + 13000);
        expect(out.map((o) => o.d.kind)).toEqual(['dispatch']);
        expect((out[0].d as any).text).toBe('and how does it differ from a deployment?');
    });

    it('a short real continuation whose words land within the grace of its stop: its own turn (was :411-417)', () => {
        const m = sealed(); headAt(m);
        m.speech(true, T + 6000); m.speech(false, T + 7500); m.final('And when would you not?', T + 8300);
        expect(m.tick(T + 9700).kind).not.toBe('supersede');
        expect(m.snapshot()).toMatchObject({ finals: 1, dispatched: false });
    });

    it('a continuation final 9 s after the previous final, voice resumed inside the window: a fresh turn, not a joined one (was :428-443)', () => {
        const m = sealed();
        m.speech(true, T); m.final('Can you reconcile the metrics on your CV?', T + 500); m.detected('whisper', T + 600); m.speech(false, T + 700);
        expect(m.tick(T + 1900).kind).toBe('dispatch');
        m.speech(true, T + 3000); m.speech(false, T + 6000); m.speech(true, T + 6400); m.speech(false, T + 9500);
        m.final('Your CV reports a nine percent churn rate and sixty percent precision; are those consistent?', T + 10000);
        expect(m.snapshot()).toMatchObject({ finals: 1, dispatched: false });
        void kinds;
    });
});
