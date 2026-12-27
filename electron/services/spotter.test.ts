import { describe, it, expect } from 'vitest';
import { createSpotter, RULE5_ACTIVE, type SpotterDeps } from './spotter';
import type { SpottedMark } from './interviewerTurn';
import type { DetectionResponse } from '../llm/prompts/questionDetection';

// Version 2's rules (design v2 section 1, T4 brief). A fake clock and a fake turn machine; times in ms.
const Q = 'what would you change in zebraword design';
const yes = (over: Partial<DetectionResponse> = {}): DetectionResponse => ({ detected: true, question: 'how would zebraword scale', intent: 'coding', confidence: 0.9, ...over });

function make() {
    let now = 0;
    let turnNow: number | null = null;
    const timers: { at: number; fn: () => void; dead: boolean }[] = [];
    const state = new Map<number, 'open' | 'marked' | 'dispatched' | 'gone'>();
    const marks: { turn: number; by: string; intent: string | null; at: number }[] = [];
    const asked: { text: string; at: number; answer(r: DetectionResponse | null): Promise<void> }[] = [];
    const noEasy: number[] = [];
    const reopens: number[] = [];
    const resumes: number[] = [];
    const logs: string[] = [];
    let onMarkedHook: (turn: number) => void = () => {};
    const deps: SpotterDeps = {
        now: () => now,
        setTimer: (fn, ms) => { const h = { at: now + ms, fn, dead: false }; timers.push(h); return h; },
        clearTimer: (h) => { (h as { dead: boolean }).dead = true; },
        markSpotted: (id): SpottedMark => {
            const s = state.get(id);
            if (id !== turnNow || !s || s === 'gone') return 'gone';
            if (s === 'dispatched') return 'dispatched';
            if (s === 'marked') return 'already';
            state.set(id, 'marked');
            return 'marked';
        },
        onMarked: (turn, by, intent) => { marks.push({ turn, by, intent, at: now }); onMarkedHook(turn); },
        askGroq: (text) => new Promise((resolve) => { asked.push({ text, at: now, answer: async (r) => { resolve(r); await Promise.resolve(); await Promise.resolve(); } }); }),
        noEasyAnswer: (id) => { noEasy.push(id); },
        reopen: () => { reopens.push(now); },
        assumeStop: () => {},
        resume: (at) => { resumes.push(at); },
        log: (l) => { logs.push(l); },
    };
    const s = createSpotter(deps);
    const go = (to: number) => {
        for (;;) {
            const due = timers.filter((h) => !h.dead && h.at <= to).sort((a, b) => a.at - b.at)[0];
            if (!due) break;
            due.dead = true; now = Math.max(now, due.at); due.fn();
        }
        now = Math.max(now, to);
    };
    const session = (why: 'up' | 'swap' | 'promoted' | 'closed', at: number, gen = 1) => { go(at); s.session({ gen, at, why }); };
    const open = (id: number | null, at: number) => {
        go(at);
        const prev = turnNow;
        turnNow = id;
        if (prev !== null && prev !== id && state.get(prev) !== 'dispatched') state.set(prev, 'gone');
        if (id !== null) state.set(id, 'open');
        s.turnIs(prev, id, at);
    };
    const on = (at: number) => { go(at); s.voice(true, at); };
    const off = (at: number) => { go(at); s.voice(false, at); };
    const final = (id: number, at: number, text = Q) => { go(at); s.final(id, text, at); };
    const words = (at: number) => { go(at); s.words(at); };
    /** Turn `id`: voice from `start` to `stop`, one final at the stop. */
    const say = (id: number, start: number, stop: number, text = Q) => { on(start); if (turnNow !== id) open(id, start); off(stop); final(id, stop, text); };
    const ruleNo = (id: number, at: number) => { go(at); s.ruleNo(id, at); };
    const dispatch = (id: number, at: number) => { go(at); state.set(id, 'dispatched'); s.dispatched(id, at); };
    const answered = (id: number, at: number) => { go(at); s.answered(id, at); };
    let n = 0;
    const call = (kind: 'question' | 'no', at: number, over: { id?: string; gen?: number; type?: 'behavioral' | 'verbal_technical' | 'coding_heavy' } = {}) => {
        go(at);
        const id = over.id ?? `c${++n}`;
        s.spot({ gen: over.gen ?? 1, id, kind, at, ...(over.type ? { type: over.type } : {}) });
        return id;
    };
    const voidCall = (id: string, at: number, gen = 1) => { go(at); s.spotVoid({ gen, id, at }); };
    const lines = (p: string) => logs.filter((l) => l.startsWith(p));
    return { s, go, session, open, on, off, final, words, say, ruleNo, dispatch, answered, call, voidCall, marks, asked, noEasy, reopens, resumes, logs, lines, state, timers, hook: (f: (t: number) => void) => { onMarkedHook = f; } };
}
/** A spotter with a 4 Live session up since 0. */
const up = () => { const h = make(); h.session('up', 0); return h; };

describe('rule 1 and binding: a call marks the turn whose stop came 600 ms or more before it', () => {
    it('marks the open turn and names the question type', () => {
        for (const [type, intent] of [['coding_heavy', 'coding'], ['verbal_technical', 'verbal'], ['behavioral', 'behavioral']] as const) {
            const h = up();
            h.say(1, 1000, 3000);
            h.call('question', 4200, { type });
            expect(h.marks).toEqual([{ turn: 1, by: '4l', intent, at: 4200 }]);
            expect(h.lines('[Spot] call=')).toEqual(['[Spot] call=question id=1:c1 turn=1 afterStopMs=1200 used=yes why=marked']);
        }
    });
    it.each(['question', 'no'] as const)('the 0.6 s minimum holds for a "%s" too', (kind) => {
        for (const [after, used] of [[590, 'used=no why=no-stop'], [610, 'used=yes']] as const) {
            const h = up();
            h.say(1, 1000, 3000);
            h.call(kind, 3000 + after);
            expect(h.lines('[Spot] call=')[0]).toContain(used);
        }
    });
    it('no type given = intent null', () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.call('question', 4200);
        expect(h.marks[0].intent).toBeNull();
    });
    it('0.59 s after the stop: not this stop (no-stop); 0.61 s: it is', () => {
        const a = up();
        a.say(1, 1000, 3000);
        a.call('question', 3590);
        expect(a.marks).toEqual([]);
        expect(a.lines('[Spot] call=')[0]).toBe('[Spot] call=question id=1:c1 turn=- afterStopMs=- used=no why=no-stop');
        const b = up();
        b.say(1, 1000, 3000);
        b.call('question', 3610);
        expect(b.marks).toHaveLength(1);
    });
    it('noise with no stop: a "no" is not used and counts as no call, so Groq is asked', () => {
        const h = up();
        h.on(1000); h.open(1, 1000);
        h.final(1, 3000);
        h.call('no', 4000);
        expect(h.lines('[Spot] call=')[0]).toContain('used=no why=no-stop');
        h.go(4999);
        expect(h.asked).toHaveLength(0);
        h.go(5000);
        expect(h.asked).toHaveLength(1);
    });
    it('two calls in one message: one mark; a question wins over a no', () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.call('no', 4200);
        h.call('question', 4200);
        h.call('question', 4200);
        expect(h.marks).toHaveLength(1);
        expect(h.lines('[Spot] call=question')[1]).toContain('used=yes why=already');
    });
    it('onMarked may dispatch inside the call', () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.hook((t) => h.dispatch(t, 4200));
        h.call('question', 4200);
        expect(h.lines('[Spot] turn=1 first=')).toEqual(['[Spot] turn=1 first=4l live31=0']);
    });
});

describe('a turn uses up voice only as far as its own last final', () => {
    it('the user talks between the stop and the final: the voice goes with the words to the new turn', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.off(4000);
        h.open(null, 4400);                 // closed before its final arrived
        h.open(2, 4700); h.final(2, 4700);
        h.call('question', 5300);
        expect(h.marks.map((m) => m.turn)).toEqual([2]);
        expect(h.lines('[Spot] call=')[0]).toContain('turn=2 afterStopMs=- used=yes why=no-stop');   // that stop is older than turn 2's words
    });
    it('a follow-up that joined the answered turn is used up when that turn closes: its call reaches no later turn', () => {
        const h = up();
        h.say(1, 1000, 3000); h.dispatch(1, 4200); h.answered(1, 4200);
        h.on(6000); h.off(8000); h.final(1, 8500);
        h.open(null, 9000);
        h.call('question', 9400);
        h.on(20_000); h.open(2, 20_000);
        expect(h.marks).toEqual([]);
    });
    it('a "no" for a voice the closed turn and the new one both saw belongs to the new one', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.off(4000);
        h.open(null, 4400); h.open(2, 4700); h.final(2, 4700);
        h.s.marked(2, 'rule', 5200);
        h.call('no', 5300);
        expect(h.noEasy).toEqual([2]);
    });
});

describe('a call with no usable voice stop (ruling 25 Dec)', () => {
    /** Turn 1 answered; turn 2 is being spoken with the detector stuck on "speaking": only the old stop exists. */
    const noisy = () => {
        const h = up();
        h.say(1, 1000, 3000); h.dispatch(1, 4200);
        h.on(20_000); h.open(2, 20_000);
        return h;
    };
    it('a "question" marks the open turn that already has words from a final', () => {
        const h = noisy();
        h.final(2, 24_000);
        h.call('question', 25_000);
        expect(h.marks.map((m) => m.turn)).toEqual([2]);
        expect(h.lines('[Spot] call=')[0]).toBe('[Spot] call=question id=1:c1 turn=2 afterStopMs=- used=yes why=assumed-stop');
    });
    it('the same when its only stop is older than its first words', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.off(1200);      // a sound, then the question under a detector stuck on "speaking"
        h.on(5000); h.words(5500); h.final(1, 7000);
        h.call('question', 8000);
        expect(h.marks.map((m) => m.turn)).toEqual([1]);
        expect(h.lines('[Spot] call=')[0]).toContain('afterStopMs=- used=yes why=assumed-stop');
        h.s.marked(1, 'rule', 8100);
        h.call('no', 8200);
        expect(h.noEasy).toEqual([]);                    // the question beside it wins
    });
    it('a short line whose final came after its stop: the question beside a "no" still wins', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.off(1200); h.final(1, 2000);
        h.call('question', 2500);
        h.s.marked(1, 'rule', 2600);
        h.call('no', 2700);
        expect(h.noEasy).toEqual([]);
    });
    it('no final before the call: the open turn is marked all the same (T11, the detector stuck on "speaking")', () => {
        const h = noisy();
        h.words(23_000);
        h.call('question', 25_000);
        expect(h.marks.map((m) => m.turn)).toEqual([2]);
        expect(h.lines('[Spot] call=')[0]).toBe('[Spot] call=question id=1:c1 turn=2 afterStopMs=- used=yes why=assumed-stop');
    });
    it('no stop at all and no turn: kept, and it expires', () => {
        const h = up();
        h.call('question', 1000);
        expect(h.lines('[Spot] call=')[0]).toContain('used=kept why=no-stop');
        h.go(31_000);
        expect(h.lines('[Spot] call=')[1]).toBe('[Spot] call=question id=1:c1 turn=- afterStopMs=- used=no why=expired');
    });
    it('a turn with its own stop after its words is judged by time as before', () => {
        const h = up();
        h.say(1, 1000, 3000); h.dispatch(1, 4200);
        h.on(5000); h.open(2, 5000); h.words(5500); h.off(6000); h.final(2, 6500);
        h.call('question', 6500);                       // 0.5 s after turn 2's stop: the earlier line's call
        expect(h.marks).toEqual([]);
        expect(h.lines('[Spot] call=')[0]).toContain('used=kept');
    });
    it.each([['soon after its stop, voice back', 4300, 4400], ['long after it, no voice since', null, 9000]] as const)(
        'a "no" %s is still stored', (_n, voiceAt, callAt) => {
            const h = up();
            h.say(1, 1000, 3000); h.s.marked(1, 'rule', 3100); h.dispatch(1, 4200);
            if (voiceAt !== null) h.on(voiceAt);
            h.call('no', callAt);
            expect(h.noEasy).toEqual([1]);
        });
    it('a "no" from a stop long ago, with voice since, is not stored on the earlier turn', () => {
        const old = up();
        old.say(1, 1000, 3000); old.s.marked(1, 'rule', 3100); old.dispatch(1, 4200);
        old.on(8000);
        old.call('no', 9000);
        expect(old.lines('[Spot] call=')[0]).toBe('[Spot] call=no id=1:c1 turn=- afterStopMs=- used=no why=no-stop');
        expect(old.noEasy).toEqual([]);
    });
});

describe('used up, and the kept question (rule 3)', () => {
    /** Turn 1 dispatched at 4200. */
    const sent = () => { const h = up(); h.say(1, 1000, 3000); h.dispatch(1, 4200); return h; };
    it('a call 0.3 s after its own turn was dispatched is used up and never reaches the next turn', () => {
        const h = sent();
        h.call('question', 4500);
        expect(h.lines('[Spot] call=')[0]).toBe('[Spot] call=question id=1:c1 turn=1 afterStopMs=1500 used=no why=answered');
        h.say(2, 6000, 7000);
        h.go(9000);
        expect(h.marks).toEqual([]);
    });
    it('the same call with a follow-up already spoken is kept', () => {
        const h = sent();
        h.on(4300); h.off(4400);
        h.call('question', 4500);
        expect(h.lines('[Spot] call=')[0]).toContain('used=kept why=');
        expect(h.lines('[Spot] call=')[0]).toContain('turn=- ');
    });
    it('a follow-up on the still open answered turn: kept, then given to the next turn it fits', () => {
        const h = sent();
        h.on(5000); h.off(6000);
        h.call('question', 7200);
        expect(h.marks).toEqual([]);
        h.open(2, 7500);
        expect(h.marks).toEqual([{ turn: 2, by: '4l', intent: null, at: 7500 }]);
    });
    it('rule 3 fits by time: a new turn whose own stop is under 0.6 s before the call does not take it', () => {
        const h = sent();
        h.on(5000); h.off(6000);
        h.call('question', 7200);
        h.on(6300); h.off(6610);   // the follow-up went on: its last stop is 0.59 s before the call
        h.open(2, 7500);
        expect(h.marks).toEqual([]);
    });
    it('no turn yet: kept, and placed when one opens', () => {
        const h = up();
        h.on(1000); h.off(3000);
        h.call('question', 4200);
        expect(h.lines('[Spot] call=')[0]).toContain('used=kept');
        h.open(1, 4300);
        expect(h.marks).toHaveLength(1);
    });
    it('tried again at a voice stop that arrives after the call', () => {
        const h = sent();
        h.on(5000); h.open(2, 5000);
        h.call('question', 5900);
        expect(h.marks).toEqual([]);
        h.off(5200);
        expect(h.marks.map((m) => m.turn)).toEqual([2]);
    });
    it('a dispatch that covers its stop ends it', () => {
        const h = sent();
        h.on(5000); h.off(6000);
        h.call('question', 7200);
        h.dispatch(1, 7300);               // the old turn supersedes and covers the follow-up
        h.open(2, 7500);
        expect(h.marks).toEqual([]);
    });
    it.each([[29_900, 1], [30_100, 0]])('kept for 30 s: placed at %i ms after the call = %i mark', (after, marks) => {
        const h = up();
        h.on(1000); h.off(3000);
        h.call('question', 4200);
        h.open(1, 4200 + after);
        expect(h.marks).toHaveLength(marks);
        expect(h.lines('[Spot] call=').filter((l) => l.endsWith('used=no why=expired'))).toHaveLength(1 - marks);
    });
});

describe('rule 2: Groq', () => {
    it.each([[5999, 0], [6000, 1]])('text rule no and no call: asked 2.0 s after the last stop (at %i ms: %i)', (at, count) => {
        const h = up();
        h.say(1, 1000, 4000);
        h.ruleNo(1, 5200);
        h.go(at);
        expect(h.asked).toHaveLength(count);
    });
    it('a "no" that comes after the 2.0 s asks at once', () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.ruleNo(1, 7000);
        expect(h.asked.map((a) => a.at)).toEqual([7000]);
        expect(h.asked[0].text).toBe(Q);
    });
    it('not asked when the text rule said nothing, or when 4 Live made a call', () => {
        const silent = up();
        silent.say(1, 1000, 3000);
        silent.go(20_000);
        expect(silent.asked).toEqual([]);
        const no = up();
        no.say(1, 1000, 3000);
        no.call('no', 4200);
        no.ruleNo(1, 4300);
        no.go(20_000);
        expect(no.asked).toEqual([]);
    });
    it('a "no" to half a sentence: new voice voids it, and Groq is asked for the grown turn', () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.call('no', 4000);
        h.on(4100); h.words(4500); h.off(5000); h.final(1, 5000);
        h.ruleNo(1, 6200);
        h.go(7000);
        expect(h.asked.map((a) => a.at)).toEqual([7000]);
    });
    it('a cancelled "no" counts as no call', () => {
        const h = up();
        h.say(1, 1000, 3000);
        const id = h.call('no', 4200);
        h.voidCall(id, 4300);
        h.ruleNo(1, 4400);
        h.go(5000);
        expect(h.asked).toHaveLength(1);
    });
    it('not asked without a final', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.off(3000);
        h.ruleNo(1, 4200);
        h.go(20_000);
        expect(h.asked).toEqual([]);
    });
    it('no session at all, or one that came up after the voice started: asked at once', () => {
        for (const late of [false, true]) {
            const h = make();
            h.on(1000); h.open(1, 1000);
            if (late) h.session('up', 1500);
            h.off(3000); h.final(1, 3000);
            h.ruleNo(1, 4200);
            expect(h.asked.map((a) => a.at)).toEqual([4200]);
            expect(h.asked).toHaveLength(1);
        }
    });
    it.each(['promoted', 'swap', 'closed'] as const)('a %s mid-question: not heard whole, asked at once, even with a "no"', async (why) => {
        const h = up();
        h.on(1000); h.open(1, 1000);
        h.session(why, 2000, 2);
        h.off(3000); h.final(1, 3000);
        h.call('no', 4000, { gen: 2 });
        h.ruleNo(1, 4200);
        expect(h.asked.map((a) => a.at)).toEqual([4200]);
        await h.asked[0].answer(null);
        expect(h.lines('[Spot] groq')[0]).toContain('why=not-whole result=none');
    });
    it('while the detector still says speaking: 2.0 s after the last words, with no rule verdict', () => {
        const h = up();
        h.on(1000); h.open(1, 1000);
        h.final(1, 2000);
        h.words(2500);
        h.go(4499);
        expect(h.asked).toEqual([]);
        h.go(4500);
        expect(h.asked).toHaveLength(1);
    });
    it('voice back long after the last words: 2.0 s from the voice, not at once', () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.call('no', 4000);
        h.ruleNo(1, 4200);
        h.on(8000);
        h.go(9999);
        expect(h.asked).toEqual([]);
        h.go(10_000);
        expect(h.asked).toHaveLength(1);
    });
    it('a question marks by turn id, with Groq\'s type, even if the turn grew; logs once', async () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.ruleNo(1, 5000);
        h.final(1, 5100, 'and why');
        h.go(5400);
        await h.asked[0].answer(yes());
        expect(h.marks).toEqual([{ turn: 1, by: 'groq', intent: 'coding', at: 5400 }]);
        expect(h.lines('[Spot] groq')).toEqual(['[Spot] groq asked turn=1 why=no-call result=question ms=400 n=1']);
    });
    it.each([
        ['not detected', yes({ detected: false })], ['confidence 0.59', yes({ confidence: 0.59 })], ['two words', yes({ question: 'why kafka' })],
    ])('%s is a "no"', async (_n, r) => {
        const h = up();
        h.say(1, 1000, 3000);
        h.ruleNo(1, 5000);
        await h.asked[0].answer(r);
        expect(h.marks).toEqual([]);
        expect(h.lines('[Spot] groq')[0]).toContain('result=no ');
    });
    it('confidence 0.6 and 3 words is a question', async () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.ruleNo(1, 5000);
        await h.asked[0].answer(yes({ confidence: 0.6, question: 'why use kafka' }));
        expect(h.marks).toHaveLength(1);
    });
    it('one content word, found only by Groq', async () => {
        const h = up();
        h.say(1, 1000, 3000, 'Why use Kafka?');
        h.ruleNo(1, 5000);
        await h.asked[0].answer(yes({ question: 'Why use Kafka?', intent: 'verbal' }));
        expect(h.marks).toEqual([{ turn: 1, by: 'groq', intent: 'verbal', at: 5000 }]);
    });
    it.each(['dispatched', 'gone'] as const)('an answer after the turn was %s does nothing', async (end) => {
        const h = up();
        h.say(1, 1000, 3000);
        h.ruleNo(1, 5000);
        if (end === 'dispatched') { h.dispatch(1, 5100); h.answered(1, 5200); } else h.open(null, 5100);
        await h.asked[0].answer(yes());
        expect(h.marks).toEqual([]);
    });
    it('declined, grown, declined again: one request in total', async () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.ruleNo(1, 5000);
        await h.asked[0].answer(yes({ detected: false }));
        h.say(1, 6000, 7000);
        h.ruleNo(1, 8200);
        h.go(20_000);
        expect(h.asked).toHaveLength(1);
    });
    it('null at once: no second request for that turn, later turns may still ask', async () => {
        const h = up();
        h.say(1, 1000, 3000);
        h.ruleNo(1, 5000);
        await h.asked[0].answer(null);
        h.ruleNo(1, 6000);
        h.go(20_000);
        expect(h.asked).toHaveLength(1);
        h.open(null, 20_000);
        h.say(2, 21_000, 23_000);
        h.ruleNo(2, 25_000);
        expect(h.asked).toHaveLength(2);
        await h.asked[1].answer(null);
        expect(h.lines('[Spot] groq')[1]).toContain('result=none ms=0 n=2');
    });
    it('the session was closed when the voice started: not heard whole', () => {
        const h = up();
        h.session('closed', 500);
        h.say(1, 1000, 3000);
        h.ruleNo(1, 4200);
        expect(h.asked.map((a) => a.at)).toEqual([4200]);
    });
    it('a turn something else marked is not asked about', () => {
        for (const by of ['rule', '3.1'] as const) {
            const h = up();
            h.say(1, 1000, 3000);
            h.s.marked(1, by, 3100);
            h.ruleNo(1, 5000);
            h.go(20_000);
            expect(h.asked).toEqual([]);
        }
    });
});

describe('rule yes, 4 Live no', () => {
    it.each(['rule first', 'no first'])('%s: logged and the arbiter told once', (order) => {
        const h = up();
        h.say(1, 1000, 3000);
        if (order === 'rule first') { h.s.marked(1, 'rule', 3100); h.dispatch(1, 4200); h.call('no', 4400); }
        else { h.call('no', 3900); h.s.marked(1, 'rule', 4000); }
        h.call('no', 4500);
        expect(h.noEasy).toEqual([1]);
        expect(h.lines('[Spot] disagree')).toEqual(['[Spot] disagree turn=1 rule=yes 4l=no n=1']);
    });
    it('no disagreement when 4 Live also called it a question, when the no was voided, or when 3.1 marked', () => {
        const q = up();
        q.say(1, 1000, 3000); q.call('question', 4000); q.s.marked(1, 'rule', 4100); q.call('no', 4200);
        expect(q.noEasy).toEqual([]);
        const v = up();
        v.say(1, 1000, 3000); v.call('no', 3900); v.on(4000); v.s.marked(1, 'rule', 4100);
        expect(v.noEasy).toEqual([]);
        const e = up();
        e.say(1, 1000, 3000); e.s.marked(1, '3.1', 3100); e.call('no', 4000);
        expect(e.noEasy).toEqual([]);
    });
});

describe('report31: rule 5 in shadow', () => {
    /** Turn 1 heard whole, declined by the rule, with a valid "no". */
    const noed = () => { const h = up(); h.say(1, 1000, 3000); h.call('no', 4000); h.ruleNo(1, 4200); return h; };
    const run = (h: ReturnType<typeof make>, v: 'match' | 'paraphrase' | 'replaced' | 'unverifiable' = 'replaced') => {
        expect(h.s.report31(v, 5000)).toBe('pass');
        return h.lines('[Spot] report31').at(-1);
    };
    it('is off', () => { expect(RULE5_ACTIVE).toBe(false); });
    it.each(['replaced', 'unverifiable'] as const)('%s with a valid "no": would-ignore, and it passes', (v) => {
        expect(run(noed(), v)).toBe('[Spot] report31 would-ignore turn=1 why=valid-no');
    });
    it.each(['match', 'paraphrase'] as const)('%s is supported', (v) => {
        expect(run(noed(), v)).toBe('[Spot] report31 passed turn=1 why=supported');
    });
    it('no turn', () => { expect(run(make())).toBe('[Spot] report31 passed turn=- why=no-turn'); });
    it('the rule did not decline', () => {
        const h = up(); h.say(1, 1000, 3000); h.call('no', 4000);
        expect(run(h)).toContain('why=not-declined');
    });
    it('Groq declined it instead (speaking, no rule verdict) counts, but only for the words it saw', async () => {
        const h = up(); h.say(1, 1000, 3000); h.ruleNo(1, 5000);
        await h.asked[0].answer(yes({ detected: false }));
        h.final(1, 5100, 'and then');      // grown: the machine's "no" is gone, Groq's is about the old words
        h.call('no', 5200);
        expect(run(h)).toContain('why=not-declined');
    });
    it.each([['no', yes({ detected: false }), 'would-ignore'], ['null', null, 'why=not-declined']] as const)(
        'Groq asked while speaking, with no rule verdict: its "%s"', async (_n, r, expected) => {
            const h = up();
            h.on(1000); h.open(1, 1000); h.final(1, 2000);
            h.go(4000);
            await h.asked[0].answer(r);
            h.off(4100); h.call('no', 5000);
            expect(run(h)).toContain(expected);
        });
    it('not heard whole', () => {
        const h = up(); h.on(1000); h.open(1, 1000); h.session('swap', 2000, 2); h.off(3000); h.final(1, 3000); h.call('no', 4000, { gen: 2 }); h.ruleNo(1, 4200);
        expect(run(h)).toContain('why=not-whole');
    });
    it('no "no", a withdrawn one, or new voice since', () => {
        const none = up(); none.say(1, 1000, 3000); none.ruleNo(1, 4200);
        expect(run(none)).toContain('why=no-valid-no');
        const w = up(); w.say(1, 1000, 3000); const id = w.call('no', 4000); w.ruleNo(1, 4200); w.voidCall(id, 4300);
        expect(run(w)).toContain('why=no-valid-no');
        const v = noed(); v.on(4500);
        expect(run(v)).toContain('why=no-valid-no');
    });
    it('another turn declined in the last 30 s without a valid "no"', () => {
        const h = up(); h.say(1, 1000, 3000); h.ruleNo(1, 4200); h.open(null, 4300);
        h.say(2, 5000, 6000); h.call('no', 7000); h.ruleNo(2, 7200);
        expect(h.s.report31('replaced', 8000)).toBe('pass');
        expect(h.lines('[Spot] report31')[0]).toContain('turn=2 why=other-declined');
        h.go(34_300);
        h.s.report31('replaced', 34_300);
        expect(h.lines('[Spot] report31')[1]).toContain('would-ignore');
    });
    it('an answer failed in the last 30 s', () => {
        const h = noed(); h.s.answerFailed(1, 4300);
        expect(run(h)).toContain('why=answer-failed');
    });
    it('a call still unplaced', () => {
        const h = up(); h.say(1, 1000, 3000); h.dispatch(1, 4200);
        h.on(5000); h.off(6000); h.call('question', 7200);
        h.on(6300); h.off(6700); h.open(2, 7500); h.final(2, 7500);   // too late a stop for the kept call
        h.call('no', 8000); h.ruleNo(2, 8200);
        expect(run(h)).toContain('why=call-unplaced');
    });
    it('a dispatch that covers a kept call\'s stop ends it: rule 5 is on again', () => {
        const h = up(); h.say(1, 1000, 3000); h.dispatch(1, 4200);
        h.on(5000); h.off(6000); h.call('question', 7200);
        h.dispatch(1, 7300);
        h.say(2, 8000, 9000); h.call('no', 10_000); h.ruleNo(2, 10_200);
        expect(run(h)).toContain('would-ignore');
    });
    it('the report is counted on the turn\'s line', () => {
        const h = up(); h.say(1, 1000, 3000); h.s.report31('match', 3500); h.s.marked(1, '3.1', 3500); h.dispatch(1, 4200); h.dispatch(1, 4300);
        expect(h.lines('[Spot] turn=1 first=')).toEqual(['[Spot] turn=1 first=3.1 live31=1']);
    });
});

describe('deaf 4 Live', () => {
    /** Turn i speaks for 2 s, from `at`; returns its stop. */
    const line = (h: ReturnType<typeof make>, i: number, at: number, text = Q) => { h.say(i, at, at + 2000, text); h.open(null, at + 2100); return at + 2000; };
    it('two turns of 4+ words with no call 3 s after the stop: reopen', () => {
        const h = up();
        line(h, 1, 1000);
        const stop = line(h, 2, 10_000);
        h.go(stop + 2999);
        expect(h.reopens).toEqual([]);
        h.go(stop + 3000);
        expect(h.reopens).toEqual([stop + 3000]);
    });
    it('not for short turns, without a session, or with a call in between', () => {
        const short = up();
        line(short, 1, 1000, 'why use kafka'); line(short, 2, 10_000, 'why use kafka'); short.go(60_000);
        expect(short.reopens).toEqual([]);
        const down = make();
        line(down, 1, 1000); line(down, 2, 10_000); down.go(60_000);
        expect(down.reopens).toEqual([]);
        const closed = up();
        closed.session('closed', 500); line(closed, 1, 1000); line(closed, 2, 10_000); closed.go(60_000);
        expect(closed.reopens).toEqual([]);
        const called = up();
        line(called, 1, 1000); called.say(2, 10_000, 12_000); called.call('no', 13_000); called.open(null, 13_100); line(called, 3, 20_000); called.go(60_000);
        expect(called.reopens).toEqual([]);
    });
    it('pauses 2 min, doubled after each reopen without a call; any call resets', () => {
        const h = up();
        let i = 0;
        const lines = (from: number, to: number) => { for (let at = from; at < to; at += 10_000) line(h, ++i, at); };
        lines(10_000, 600_000);
        h.go(600_000);
        // first at the second line's stop + 3 s, then 120 s, 240 s later (the next line that ends deaf after the pause)
        expect(h.reopens).toEqual([25_000, 145_000, 385_000]);
        h.say(++i, 600_000, 602_000); h.call('no', 603_000); h.open(null, 603_100);
        lines(610_000, 640_000);
        h.go(650_000);
        expect(h.reopens.slice(3)).toEqual([625_000]);
    });
});

describe('joinsTurn', () => {
    /** Turn 1 answered (voice 1000-3000), then turn 2 starting `gap` after its stop. */
    const two = (gap: number) => {
        const h = up();
        h.say(1, 1000, 3000); h.dispatch(1, 4200); h.answered(1, 4200);
        h.say(2, 3000 + gap, 4000 + gap);
        return h;
    };
    it.each([[4900, 1], [5100, undefined]])('a gap of %i ms: joins %s', (gap, joins) => {
        const h = two(gap);
        expect(h.s.joinsTurn(2)).toBe(joins);
        expect(h.lines('[Spot] turn=2 joins=')).toEqual([`[Spot] turn=2 joins=${joins ?? '-'} gapMs=${gap}`]);
    });
    it('every gap between the two stops counts, not their total', () => {
        const h = two(4000);
        h.say(2, 11_000, 12_000);   // 4 s after turn 2's first piece
        expect(h.s.joinsTurn(2)).toBe(1);
    });
    it('stays as first given', () => {
        const h = two(1000);
        expect(h.s.joinsTurn(2)).toBe(1);
        h.say(2, 15_000, 16_000);
        expect(h.s.joinsTurn(2)).toBe(1);
        expect(h.lines('[Spot] turn=2 joins=')).toHaveLength(1);
    });
    it('not without an answer, without a stop, or past a turn with words', () => {
        const unanswered = up();
        unanswered.say(1, 1000, 3000); unanswered.dispatch(1, 4200); unanswered.say(2, 5000, 6000);
        expect(unanswered.s.joinsTurn(2)).toBeUndefined();
        const noStop = up();
        noStop.open(1, 900); noStop.final(1, 1000); noStop.dispatch(1, 2000); noStop.answered(1, 2000); noStop.say(2, 3000, 4000);
        expect(noStop.s.joinsTurn(2)).toBeUndefined();
        const between = two(1000);
        between.open(null, 5100); between.say(3, 5500, 6000);
        expect(between.s.joinsTurn(3)).toBeUndefined();
        expect(up().s.joinsTurn(7)).toBeUndefined();
    });
    it('a long first turn keeps its stop past 60 s', () => {
        const h = up();
        h.say(1, 1000, 3000); h.dispatch(1, 4200); h.answered(1, 4200);
        for (let at = 6000; at < 90_000; at += 4000) h.say(2, at, at + 2000);
        expect(h.s.joinsTurn(2)).toBe(1);
    });
});

describe('safety', () => {
    it('reset() with a timer, a kept call and Groq in flight: nothing happens afterwards', async () => {
        const h = up();
        h.say(1, 1000, 3000); h.ruleNo(1, 6000);
        expect(h.asked).toHaveLength(1);
        h.open(null, 6100); h.on(7000); h.off(7100); h.call('question', 8000);
        expect(h.lines('[Spot] call=')[0]).toContain('used=kept');
        h.s.reset();
        expect(h.timers.filter((t) => !t.dead)).toEqual([]);
        const before = h.logs.length;
        await h.asked[0].answer(yes());
        h.go(100_000);
        h.open(2, 100_100);
        expect(h.marks).toEqual([]);
        expect(h.logs.length).toBe(before);
        expect(h.asked).toHaveLength(1);
        expect(h.reopens).toEqual([]);
    });
    it('unknown turn ids are a no-op', () => {
        const h = up();
        expect(() => { h.s.ruleNo(9, 1); h.s.marked(9, 'rule', 1); h.s.dispatched(9, 1); h.s.answered(9, 1); h.s.answerFailed(9, 1); h.s.turnIs(9, null, 1); }).not.toThrow();
        expect(h.s.joinsTurn(9)).toBeUndefined();
        expect(h.logs).toEqual([]);
    });
    it('a throwing dependency does not reach main', () => {
        const h = up();
        h.hook(() => { throw new Error('boom'); });
        h.say(1, 1000, 3000);
        expect(() => h.call('question', 4200)).not.toThrow();
        expect(h.logs.at(-1)).toBe('[Spot] error Error');
    });
    it('log lines hold no transcript or question text', async () => {
        const h = up();
        h.say(1, 1000, 3000); h.ruleNo(1, 5000);
        await h.asked[0].answer(yes());
        h.call('question', 5100); h.s.report31('replaced', 5200); h.dispatch(1, 5300); h.answered(1, 5300);
        h.say(2, 6000, 7000); h.s.joinsTurn(2);
        expect(h.logs.length).toBeGreaterThan(3);
        expect(h.logs.join('\n')).not.toContain('zebraword');
    });
});


describe('T11: an assumed stop, rule by rule', () => {
    const tags = (h: ReturnType<typeof make>) => h.lines('[Spot] assumed-stop');
    /** Turn 1 open with a final, the detector stuck on "speaking" since 1000. */
    const stuck = () => { const h = up(); h.on(1000); h.open(1, 1000); h.words(5000); return h; };
    it('a stop over 3 s old is not this utterance\'s, though the words began before it', () => {
        const h = up();
        h.say(1, 1000, 3000); h.on(3500);
        h.call('question', 6500);
        expect(tags(h)).toEqual(['[Spot] assumed-stop turn=1 id=1:c1']);
    });
    it('the voice that came back with new words has no stop of its own, however recent the assumed one', () => {
        const h = stuck();
        h.call('question', 6000);
        h.final(1, 6100);
        h.words(6200);
        h.call('question', 7000);
        expect(tags(h)).toHaveLength(2);
    });
    it('interims before the Finalize is answered are old audio: the voice stays stopped', () => {
        const h = stuck();
        h.call('question', 6000);
        h.words(6080);                       // 77 ms after the call in the smoke log
        h.call('question', 6300);
        expect(tags(h)).toHaveLength(1);
        expect(h.s.voice(false, 6500)).toBe(false);
    });
    it('after the dispatch the next voice-on passes again; the assumed stretch\'s own stop never does', () => {
        const h = stuck();
        h.call('question', 6000);
        h.final(1, 6100); h.dispatch(1, 6600);
        expect(h.s.voice(false, 7000)).toBe(false);
        expect(h.s.voice(true, 9000)).toBe(true);
    });
    it('before the dispatch noise does not give the voice back', () => {
        const h = stuck();
        h.call('question', 6000);
        expect(h.s.voice(false, 6100)).toBe(false);
        expect(h.s.voice(true, 6200)).toBe(false);
    });
    it('the open turn is marked though the assumed stop lies before the previous turn\'s last words', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.final(1, 5900); h.dispatch(1, 5950);
        h.open(2, 6000); h.words(6050);
        h.call('question', 6500);
        expect(h.marks.map((m) => m.turn)).toEqual([2]);
    });
});

describe('T11: a late call in noise', () => {
    it('after its turn was answered, with no words since, never marks the next turn', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.words(5000); h.final(1, 5500); h.dispatch(1, 6000);
        h.call('question', 8000);                       // the detector still "speaking"
        h.open(2, 8500);
        expect(h.marks).toEqual([]);
        expect(h.lines('[Spot] call=')[0]).toBe('[Spot] call=question id=1:c1 turn=- afterStopMs=- used=no why=answered');
    });
});

describe('T11: whose call is it, after a dispatch in noise', () => {
    /** Turn 1 dispatched with the detector stuck on "speaking"; the next utterance's words are coming. */
    const sent = (called: boolean) => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.words(5000); h.final(1, 5500);
        if (called) h.call('question', 5600);
        h.dispatch(1, 6000);
        h.words(7000);
        return h;
    };
    it('next words under 1 s old: this is the last answer\'s call, late, and the next turn is not marked', () => {
        const h = sent(false);
        h.call('question', 7900);
        h.open(2, 8500);
        expect(h.marks).toEqual([]);
    });
    it('it had its call: this one is kept for the turn that opens', () => {
        const h = sent(true);
        h.words(9000);
        h.call('question', 10_000);
        h.open(2, 10_500);
        expect(h.marks.map((m) => m.turn)).toEqual([1, 2]);
    });
});

describe('T11: a second call for an answered turn', () => {
    it('with no words since its dispatch it is used up, though the turn had its call', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.words(2500); h.off(3000); h.final(1, 3500);
        h.call('question', 4200);
        h.on(4500);                                     // noise from here on
        h.dispatch(1, 4600);
        h.call('question', 8000);
        h.open(2, 8500);
        expect(h.marks.map((m) => m.turn)).toEqual([1]);
    });
});

describe('T11 review: which question the call is', () => {
    it('F1: the answered turn had no call of its own, the next question was heard over 1 s ago: the call is the new one\'s', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.words(5000); h.final(1, 5500); h.dispatch(1, 6000);
        h.words(7000);
        h.call('question', 9000);
        h.open(2, 9300);
        expect(h.marks.map((m) => m.turn)).toEqual([2]);
    });
    it('F3: a final just heard, its turn closed, the open one has none: the call is the closed turn\'s', () => {
        const h = up();
        h.on(1000); h.open(1, 1000); h.words(5000); h.final(1, 5500);
        h.open(2, 5800);
        h.call('question', 6500);
        expect(h.marks).toEqual([]);
    });
});

describe('a muted Deepgram after an assumed stop', () => {
    const stuck = () => { const h = up(); h.on(1000); h.open(1, 1000); h.words(5000); h.call('question', 6000); h.final(1, 9000); return h; };
    const muted = (h: ReturnType<typeof make>, at: number) => { h.go(at); h.s.sttMuted(); };
    it('the voice comes back at once when the turn is done, and the next call assumes a stop again', () => {
        const h = stuck();
        h.dispatch(1, 10_000);
        muted(h, 12_000);
        expect(h.resumes).toEqual([12_000]);
        h.call('question', 20_000);
        expect(h.lines('[Spot] assumed-stop')).toHaveLength(2);
    });
    it('before the dispatch it waits: the voice must not hold the question back', () => {
        const h = stuck();
        muted(h, 9500);
        expect(h.resumes).toEqual([]);
        h.dispatch(1, 10_000);
        expect(h.resumes).toEqual([10_000]);
    });
    it('the detector reported its own stop since: nothing to bring back', () => {
        const h = stuck();
        h.dispatch(1, 10_000);
        h.off(11_000);
        muted(h, 12_000);
        expect(h.resumes).toEqual([]);
        expect(h.s.voice(true, 13_000)).toBe(true);
    });
    it('no assumed stop: nothing happens, and it is not remembered for a later one', () => {
        const h = up();
        h.on(1000); h.open(1, 1000);
        muted(h, 2000);
        h.words(5000); h.call('question', 6000); h.final(1, 6100); h.dispatch(1, 7000);
        h.go(20_000);
        expect(h.resumes).toEqual([]);
    });
});
