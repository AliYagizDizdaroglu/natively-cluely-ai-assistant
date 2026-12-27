import { describe, it, expect } from 'vitest';
import { createInterviewerTurn, readsFinished, type TurnDecision, type FinalProvenance } from './interviewerTurn';
import type { Follows } from './follower';

/** Version 2, step 2: a final on a dispatched, unsealed turn opens a follower and never replaces (DESIGN-s2 section A + rulings). Invented text only. */
type Sent = Extract<TurnDecision, { kind: 'dispatch' | 'supersede' }> & { id: number; at: number; follows?: Follows };

function rig(split: boolean | 'absent' = true) {
    let on = split;
    const turn = createInterviewerTurn(undefined, readsFinished, { revive: true, seal: true, rescue: true, ...(split === 'absent' ? {} : { split: () => on === true }) });
    let now = 100_000;
    const sent: Sent[] = [];
    const tick = () => {
        for (let i = 0; i < 8; i++) {
            const d = turn.tick(now);
            if (d.kind === 'idle' || d.kind === 'hold') break;
            if (d.kind === 'dispatch' || d.kind === 'supersede') sent.push({ ...d, id: turn.snapshot().id!, at: now });
        }
    };
    const wait = (ms: number) => {
        const until = now + ms;
        for (let n = turn.nextTimerAt(now); n !== null && n <= until; n = turn.nextTimerAt(now)) { now = n; tick(); }
        now = until;
        tick();
    };
    const final = (text: string, prov?: FinalProvenance) => { const r = turn.final(text, now, prov); tick(); return r; };
    const say = (text: string) => { turn.speech(true, now); wait(1500); turn.speech(false, now); return final(text); };
    /** A first question the text rule or 4 Live marked, with an answer committed unless `answered` is false. */
    const ask = (text: string, answered = true) => {
        say(text);
        turn.detected('whisper', now);
        wait(4000);
        const d = sent.at(-1)!;
        if (answered) { turn.answerDue(d.id, now); turn.answerShown(d.id); }
        return d;
    };
    return { turn, sent, wait, final, say, ask, now: () => now, split: (v: boolean) => { on = v; } };
}

const T1 = 'Explain how a hash map handles collisions.';   // no "?": unsealed

describe('split off: today', () => {
    for (const split of [false, 'absent'] as const) {
        it(`split ${split}: a second final supersedes`, () => {
            const r = rig(split);
            r.ask(T1);
            r.say('Using open addressing.');
            r.wait(4000);
            expect(r.sent.map((d) => d.kind)).toEqual(['dispatch', 'supersede']);
            expect(r.sent[1]).not.toHaveProperty('follows');
        });
    }
});

describe('follower', () => {
    const two = (own: string, first = T1, answered = true) => {
        const r = rig();
        r.ask(first, answered);
        r.say(own);
        r.wait(4000);
        return r;
    };

    it('C15 shape: words with no voice after the dispatch go out at the settle, as the replacement would', () => {
        const at = (split: boolean) => {
            const r = rig(split);
            r.ask(T1);
            r.wait(1000);
            r.final('Using open addressing.');
            const from = r.now();
            r.wait(5000);
            return r.sent[1].at - from;
        };
        expect([at(false), at(true)]).toEqual([400, 400]);
    });

    it('a constraint: its own turn, the sent text is T1 plus its own words', () => {
        const r = two('Assume ten million users.');
        expect(r.sent.map((d) => d.kind)).toEqual(['dispatch', 'dispatch']);
        expect(r.sent[1].id).toBe(2);
        expect(r.sent[1].text).toBe(`${T1} Assume ten million users.`);
        expect(r.sent[1].follows).toEqual({ turn: 1, why: 'sent', joined: true, leaderJoined: false, own: 'Assume ten million users.' });
        expect(r.sent[0]).not.toHaveProperty('follows');
    });

    it('goes out when the replacement would have, with no mark', () => {
        const v1 = rig(false), v2 = rig();
        for (const r of [v1, v2]) { r.ask(T1); r.say('Using open addressing.'); r.wait(4000); }
        expect(v2.sent[1].at).toBe(v1.sent[1].at);
    });

    it('a question of its own (ends in "?", 4+ words) goes out alone', () => {
        const r = two('What does the load factor do?');
        expect(r.sent[1].text).toBe('What does the load factor do?');
        expect(r.sent[1].follows).toMatchObject({ joined: false, why: 'sent' });
    });

    it('a coding request goes out alone without a "?"', () => {
        expect(two('Write a function that reverses a list.').sent[1].text).toBe('Write a function that reverses a list.');
    });

    for (const own of ['When I say scale, I mean ten million users.', 'What I mean is Postgres, not Mongo.', 'Which should run on Postgres, not Mongo.']) {
        it(`R1: a correction that opens with a question word stays joined: ${own}`, () => {
            expect(two(own).sent[1].text).toBe(`${T1} ${own}`);
        });
    }

    it('R1: a short "?" follow-up is joined', () => {
        expect(two('And in Rust?').sent[1].text).toBe(`${T1} And in Rust?`);
    });

    it('T1 mentions the screen: joined, so the screenshot is taken again', () => {
        const first = 'Take a look at the code on screen.';
        expect(two('What does the loop do?', first).sent[1].text).toBe(`${first} What does the loop do?`);
    });

    it('reads finished is judged on T1 plus own: a short tail does not wait the unfinished hold', () => {
        const r = rig();
        r.ask(T1);
        r.say('In Go.');
        const stopped = r.now();
        r.wait(6000);
        expect(r.sent[1].at - stopped).toBe(1200);
    });

    it('nor does a short request that goes out alone', () => {
        const r = rig();
        r.ask(T1);
        r.say('Write the resize function.');
        const stopped = r.now();
        r.wait(6000);
        expect(r.sent[1].text).toBe('Write the resize function.');
        expect(r.sent[1].at - stopped).toBe(1200);
    });

    it('a sealed question then a statement: not a follower', () => {
        const r = two('Assume ten million users.', 'How does a hash map handle collisions?');
        r.turn.detected('whisper', r.now());
        r.wait(4000);
        expect(r.sent[1].text).toBe('Assume ten million users.');
        expect(r.sent[1]).not.toHaveProperty('follows');
    });

    it('three parts: the third holds the joined text that was sent', () => {
        const r = two('Assume ten million users.');
        r.turn.answerDue(2, r.now());
        r.say('On a budget.');
        r.wait(4000);
        expect(r.sent[2].text).toBe(`${T1} Assume ten million users. On a budget.`);
        expect(r.sent[2].follows).toMatchObject({ turn: 2, joined: true, leaderJoined: true });
    });

    describe('R2: a repeat', () => {
        for (const own of [T1, 'how a hash map handles collisions', 'Explain how a hash map handles those collisions.']) {
            it(`sends nothing: ${own}`, () => {
                const r = two(own);
                expect(r.sent[1].follows).toMatchObject({ why: 'follow-repeat', turn: 1 });
            });
        }
        it('a part of the joined text that was sent is a repeat too', () => {
            const r = two('Assume ten million users.');
            r.turn.answerDue(2, r.now());
            r.turn.answerShown(2);
            r.say('Assume ten million users.');
            r.wait(4000);
            expect(r.sent[2].follows!.why).toBe('follow-repeat');
        });
        it('under 4 words is never a repeat: "Why?" contained in T1 goes out joined', () => {
            const first = 'Tell me why you chose a hash map.';
            const r = two('Why?', first);
            expect(r.sent[1].follows!.why).toBe('sent');
            expect(r.sent[1].text).toBe(`${first} Why?`);
        });
        it('"In Java?" after "... in Go" goes out', () => {
            expect(two('In Java?', 'Explain how you would write the limiter in Go.').sent[1].follows!.why).toBe('sent');
        });
        it('the same frame with one swapped content word goes out, however similar', () => {
            const r = two('How would you build a small rate limiter in Java?', 'How would you build a small rate limiter in Go');
            expect(r.sent[1].follows!.why).toBe('sent');
            expect(r.sent[1].text).toBe('How would you build a small rate limiter in Java?');
        });
        for (const own of ['Explain how a hash map handles no collisions.', 'Why a hash map handles collisions.']) {
            it(`one new word is enough: ${own}`, () => {
                expect(two(own).sent[1].follows!.why).toBe('sent');
            });
        }
        const HEARD = 'Explain how a hashmap handles collisions and resizing under load';   // the ear's spelling
        const TYPED = 'Explain how a hash map handles collisions and resizing under load.';
        it('two spellings of a transcript T1 is not a repeat: similarity is only for the ear\'s words', () => {
            expect(two(TYPED, `${HEARD}.`).sent[1].follows!.why).toBe('sent');
        });
        const fromEar = (heard: string, typed: string) => {
            const r = rig();
            r.turn.liveClaim(heard, r.now());
            r.turn.detected('live', r.now());
            r.wait(10_000);
            expect(r.sent[0].fromLive).toBe(true);
            r.turn.answerDue(1, r.now());
            r.turn.answerShown(1);
            r.wait(1000);
            r.final(typed);
            r.wait(4000);
            return r.sent[1].follows!.why;
        };
        it('T1 sent on the ear\'s words only, then its transcript spelled differently: one answer', () => {
            expect(fromEar(HEARD, TYPED)).toBe('follow-repeat');
        });
        it('not even then for own words under 4 words', () => {
            expect(fromEar('Explain the hashmap collisions', 'The hashmap collisions.')).toBe('sent');   // 3 words, over the threshold
        });
        const Q = 'How does a hash map handle collisions';   // Deepgram lost the "?": unsealed
        it('ending in "?" goes out when T1 has no answer', () => {
            expect(two(`${Q}?`, Q, false).sent[1].follows!.why).toBe('sent');
        });
        it('ending in "?" goes out when T1 failed, and not when it did not', () => {
            const r = rig();
            r.ask(Q);
            r.turn.answerFailed(1, r.now());
            r.say(`${Q}?`);
            r.wait(4000);
            expect(r.sent[1].follows!.why).toBe('sent');
            expect(two(`${Q}?`, Q).sent[1].follows!.why).toBe('follow-repeat');
        });
        it('ending without "?" goes out too when T1 failed', () => {
            expect(two(T1, T1, false).sent[1].follows!.why).toBe('sent');
        });
    });

    describe('R5: a follower that asks nothing', () => {
        it('is dispatched as follow-empty and T1\'s text stays the leader text', () => {
            const r = two('Take your time.');
            expect(r.sent[1].follows).toMatchObject({ why: 'follow-empty', turn: 1 });
            r.turn.answerDue(2, r.now());
            r.say('Using open addressing.');
            r.wait(4000);
            expect(r.sent[2].text).toBe(`${T1} Using open addressing.`);
            expect(r.sent[2].follows).toMatchObject({ turn: 1, leaderJoined: false });
        });
        it('with answerDue on it, the ear\'s late report of T1 is still a late report', () => {
            const r = two('Okay.');
            r.turn.answerDue(2, r.now());
            r.wait(12_000);
            expect(r.turn.lateReport(r.now())).not.toBeNull();
        });
    });

    it('C15: the second part\'s words were showing at the dispatch: never absorbed', () => {
        const r = rig();
        r.say('We run our models on a single large machine.');
        r.turn.detected('whisper', r.now());
        const began = r.now() + 200;
        r.wait(4000);
        r.turn.answerDue(1, r.now());
        r.turn.answered(1, r.now());   // main, when the answer starts: what lets a late final be absorbed
        const d = r.sent[0];
        expect(r.final('how would you split it up?', { onsetAt: began, textSinceAt: began })).toBe('joined');
        r.wait(4000);
        expect(r.sent[1].id).not.toBe(d.id);
    });

    it('two tail finals of one breath: neither is absorbed', () => {
        const r = rig();
        r.say('We run our models on a single large machine.');
        r.turn.detected('whisper', r.now());
        const began = r.now() + 200;
        r.wait(4000);
        r.turn.answerDue(1, r.now());
        r.turn.answered(1, r.now());
        expect(r.final('how would you split it', { onsetAt: began, textSinceAt: began })).toBe('joined');
        expect(r.final('across many machines?', { onsetAt: began, textSinceAt: began })).toBe('joined');
        r.wait(4000);
        expect(r.sent[1].follows!.own).toBe('how would you split it across many machines?');
    });

    it('the ear\'s paraphrase after the dispatch opens nothing', () => {
        const r = rig();
        r.ask(T1);
        r.turn.liveClaim('How are hash map collisions handled?', r.now());
        r.turn.detected('live', r.now());
        r.wait(20_000);
        expect(r.sent).toHaveLength(1);
    });

    it('stuck voice detector: the 8 s fail-safe still sends the follower', () => {
        const r = rig();
        r.ask(T1);
        r.turn.speech(true, r.now());
        r.wait(500);
        r.final('Using open addressing.');
        const at = r.now();
        r.wait(20_000);
        expect(r.sent[1].at).toBe(at + 8000);
    });

    it('a replacement already pending when Version 2 comes on goes out as one, no words lost', () => {
        const r = rig();
        r.split(false);
        r.ask(T1);
        r.turn.speech(true, r.now());
        r.final('Using open addressing.');
        r.split(true);
        r.final('And no extra memory.');
        r.turn.speech(false, r.now());
        r.wait(4000);
        expect(r.sent[1].kind).toBe('supersede');
        expect(r.sent[1].text).toBe(`${T1} Using open addressing. And no extra memory.`);
    });

    it('2 to 1 with a follower open: it still goes out as a follower', () => {
        const r = rig();
        r.ask(T1);
        r.say('Using open addressing.');
        r.split(false);
        r.wait(4000);
        expect(r.sent[1].follows!.turn).toBe(1);
    });

    it('the snapshot says an open turn follows', () => {
        const r = rig();
        r.ask(T1);
        expect(r.turn.snapshot()).not.toHaveProperty('follows');
        r.say('Using open addressing.');
        expect(r.turn.snapshot().follows).toBe(true);
    });
});

/** T12 review: a second answer costs a line on screen, a lost question costs the interview (ruling R2''). */
describe('R2\'\': a repeat is dropped only when its answer is on screen and the words are near-equal', () => {
    const followUp = (first: string, own: string, t1: (r: ReturnType<typeof rig>) => void = () => {}) => {
        const r = rig();
        r.ask(first, false);
        t1(r);
        r.say(own);
        r.wait(4000);
        return r.sent[1].follows!.why;
    };
    const shown = (r: ReturnType<typeof rig>) => { r.turn.answerDue(1, r.now()); r.turn.answerShown(1); };
    const WALK = 'Walk me through how you would shard the database.';

    it('MF1: a new question built only from the first one\'s words goes out', () => {
        expect(followUp('Tell me how you would design a database that has to scale across regions.', 'How would you scale the database?', shown)).toBe('sent');
    });
    it('MF2: the answer failed and the interviewer repeats it without "?"', () => {
        expect(followUp(WALK, WALK, (r) => { r.turn.answerDue(1, r.now()); r.turn.answerFailed(1, r.now()); })).toBe('sent');
    });
    it('it failed after some text showed: the repeat goes out', () => {
        expect(followUp(WALK, WALK, (r) => { shown(r); r.turn.answerFailed(1, r.now()); })).toBe('sent');
    });
    it('SF1: a repeat while the answer is pending goes out (it may still fail)', () => {
        expect(followUp(WALK, WALK, (r) => r.turn.answerDue(1, r.now()))).toBe('sent');
    });
    it('with text on screen the near-equal repeat sends nothing', () => {
        expect(followUp(WALK, WALK, shown)).toBe('follow-repeat');
    });
});

describe('SF2: back to Version 1 on a dispatched follower', () => {
    const switched = (second: string) => {
        const r = rig();
        r.ask(T1);
        r.say(second);
        r.wait(4000);
        r.split(false);
        r.say('On a budget.');
        r.wait(4000);
        return r.sent.at(-1)!;
    };
    it('the replacement of a joined answer keeps the first question', () => {
        const d = switched('Assume ten million users.');
        expect(d.kind).toBe('supersede');
        expect(d.text).toBe(`${T1} Assume ten million users. On a budget.`);
    });
    it('a follower that sent its own words alone is replaced by its own', () => {
        expect(switched('Write the resize function.').text).toBe('Write the resize function. On a budget.');
    });
});

describe('SF3: what a silent follower leaves behind', () => {
    it('it is never sealed, so the next part still follows the first', () => {
        const r = rig();
        r.ask(T1);
        r.say('Okay?');
        r.wait(4000);
        expect(r.sent[1]).not.toHaveProperty('sealed');
        r.say('Using open addressing.');
        r.wait(4000);
        expect(r.sent[2].text).toBe(`${T1} Using open addressing.`);
    });
    it('it keeps that the first went out on the ear\'s words', () => {
        const r = rig();
        r.turn.liveClaim('Explain how a hashmap handles collisions and resizing under load', r.now());
        r.turn.detected('live', r.now());
        r.wait(10_000);
        r.turn.answerDue(1, r.now());
        r.turn.answerShown(1);
        r.wait(1000);
        r.final('Okay.');
        r.wait(4000);
        r.final('Explain how a hash map handles collisions and resizing under load.');
        r.wait(4000);
        expect(r.sent[2].follows!.why).toBe('follow-repeat');
    });
});

describe('three holes before the smoke', () => {
    const WALK = 'Walk me through how you would shard the database.';
    const repeatAfter = (t1: (r: ReturnType<typeof rig>) => void) => {
        const r = rig();
        r.ask(WALK, false);
        r.turn.answerDue(1, r.now());
        t1(r);
        r.say(WALK);
        r.wait(4000);
        return r.sent[1].follows!.why;
    };
    it('back to Version 1 after a silent follower: the next question is replaced without the first in front', () => {
        const r = rig();
        r.ask(T1);
        r.say('Okay.');
        r.wait(4000);
        r.split(false);
        r.say('What would the load factor be?');
        r.wait(4000);
        expect(r.sent.at(-1)!.text).toBe('Okay. What would the load factor be?');
    });
    it('a turn whose answer ended failed is never shown, whatever text reaches the screen after', () => {
        expect(repeatAfter((r) => { r.turn.answerNeverShown(1); r.turn.answerShown(1); })).toBe('sent');
        expect(repeatAfter((r) => { r.turn.answerShown(1); r.turn.answerNeverShown(1); })).toBe('sent');
    });
    it('an emptied screen shows nothing, until text reaches it again', () => {
        expect(repeatAfter((r) => { r.turn.answerShown(1); r.turn.forgetShown(); })).toBe('sent');
        expect(repeatAfter((r) => { r.turn.forgetShown(); r.turn.answerShown(1); })).toBe('follow-repeat');
    });
});

describe('review of 8668a699: words that ask nothing after a lost answer send it again', () => {
    const okay = (t1: (r: ReturnType<typeof rig>) => void, answered = true) => {
        const r = rig();
        r.ask(T1, answered);
        t1(r);
        r.say('Okay.');
        r.wait(4000);
        return r.sent[1];
    };
    it('its answer was dropped before it started (answerFailed alone)', () => {
        const d = okay((r) => r.turn.answerFailed(1, r.now()));
        expect(d.follows!.why).toBe('sent');
        expect(d.text).toBe(`${T1} Okay.`);
    });
    it('no answer was ever started for it', () => {
        expect(okay(() => {}, false).follows!.why).toBe('sent');
    });
    it('a pending or completed answer is not lost', () => {
        expect(okay(() => {}).follows!.why).toBe('follow-empty');
        expect(okay((r) => r.turn.forgetShown()).follows!.why).toBe('follow-empty');
    });
});
