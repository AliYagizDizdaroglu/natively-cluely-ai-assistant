import { describe, it, expect } from 'vitest';
import { followerAsksNothing } from './follower';

describe('followerAsksNothing (R3)', () => {
    for (const own of ['Okay.', 'Right, yeah.', 'Mm-hmm.', 'Take your time.', 'Just think out loud.', 'That makes sense.', 'Okay, no rush.', 'Sure. Go ahead.', 'Take your time, just think out loud.', 'How are you doing today?', '']) {
        it(`nothing: ${JSON.stringify(own)}`, () => expect(followerAsksNothing(own)).toBe(true));
    }
    for (const own of ['In Go.', 'Why?', 'No, Postgres.', 'On a budget.', 'Take your time complexity into account.', 'That makes sense, but what about writes?', "We'll come back to that."]) {
        it(`something: ${JSON.stringify(own)}`, () => expect(followerAsksNothing(own)).toBe(false));
    }
});
