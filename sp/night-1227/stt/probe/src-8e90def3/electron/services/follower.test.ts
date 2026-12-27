import { describe, it, expect } from 'vitest';
import { followerAsksNothing, followerPlan } from './follower';

describe('followerAsksNothing (R3)', () => {
    for (const own of ['Okay.', 'Right, yeah.', 'Mm-hmm.', 'Take your time.', 'Just think out loud.', 'That makes sense.', 'Okay, no rush.', 'Sure. Go ahead.', 'Take your time, just think out loud.', 'How are you doing today?', '']) {
        it(`nothing: ${JSON.stringify(own)}`, () => expect(followerAsksNothing(own)).toBe(true));
    }
    for (const own of ['In Go.', 'Why?', 'No, Postgres.', 'On a budget.', 'Take your time complexity into account.', 'That makes sense, but what about writes?', "We'll come back to that."]) {
        it(`something: ${JSON.stringify(own)}`, () => expect(followerAsksNothing(own)).toBe(false));
    }
});

describe('R3: words in any script are words', () => {
    for (const own of ['А почему?', 'Neden öyle?', 'なぜですか']) {
        it(`something: ${JSON.stringify(own)}`, () => expect(followerAsksNothing(own)).toBe(false));
    }
});

/** Review of 8668a699: a repeat is the same words in the same order. When unsure it is answered. */
describe('a repeat keeps the order of the words', () => {
    const why = (sent: string, own: string, heard = false) => followerPlan(own, sent, true, heard).why;
    const MOVE = 'Explain how you would migrate from Oracle to Postgres.';

    it('a swapped direction is a new question', () => {
        expect(why(MOVE, 'Explain how you would migrate from Postgres to Oracle.')).toBe('sent');
        expect(why(MOVE, 'And how would you migrate from Postgres to Oracle?')).toBe('sent');
        expect(why(MOVE, 'Explain how you would migrate from Postgres to Oracle.', true)).toBe('sent');
    });
    it('"was" and "should" are words', () => {
        expect(why('Tell me how the release process was done on your team.', 'Tell me how the release process should be done on your team.')).toBe('sent');
    });
    it('a dropped "not" is a new question', () => {
        expect(why('Why would you not use an index on that column?', 'Why would you use an index on that column?')).toBe('sent');
    });
    it('different symbols are different words', () => {
        expect(why('How would you manage memory safely in C++ here?', 'How would you manage memory safely in C# here?')).toBe('sent');
    });
    it('a word outside a-z is compared too', () => {
        expect(why('Explain how you would sort these names in Turkish order.', 'Explain how you would sort these names in çağ Turkish order.')).toBe('sent');
    });
    it('pure filler and this/that/these/those do not matter', () => {
        expect(why(MOVE, 'Um, explain how you would just migrate from Oracle to Postgres, please.')).toBe('follow-repeat');
        expect(why('Explain how a hash map handles collisions.', 'Explain how a hash map handles those collisions.')).toBe('follow-repeat');
    });
    it("the ear's own spelling still counts as the same words", () => {
        expect(why('Explain how a hashmap handles collisions and resizing under load', 'Explain how a hash map handles collisions and resizing under load.', true)).toBe('follow-repeat');
    });
});
